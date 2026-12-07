import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  accessibleBranchIds,
  canAccessBranch,
  getCurrentUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const paymentSchema = z
  .object({
    branchId: z.string().min(1).max(64),
    reservationId: z.string().max(64).optional(),
    packageReservationId: z.string().max(64).optional(),
    eventReservationId: z.string().max(64).optional(),
    amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
    method: z.enum(["CASH", "BANK_TRANSFER", "OTHER"]),
    reference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).optional(),
    idempotencyKey: z.string().uuid(),
  })
  .refine(
    (data) =>
      [
        data.reservationId,
        data.packageReservationId,
        data.eventReservationId,
      ].filter(Boolean).length <= 1,
  );

const paymentRoles = [
  "SUPER_ADMIN",
  "ADMIN",
  "BRANCH_MANAGER",
  "RECEPTION",
  "FINANCE",
];

function canUsePayments(role: string) {
  return paymentRoles.includes(role);
}

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to view payment records." },
      { status: 401 },
    );
  if (!canUsePayments(user.role))
    return NextResponse.json(
      { error: "You do not have permission to view payment records." },
      { status: 403 },
    );

  const branchIds = accessibleBranchIds(user);
  const branchWhere = branchIds === null ? {} : { branchId: { in: branchIds } };
  const branchFilter = branchIds === null ? {} : { id: { in: branchIds } };

  try {
    const [
      payments,
      branches,
      reservations,
      packageReservations,
      eventReservations,
    ] = await Promise.all([
      prisma.payment.findMany({
        where: branchWhere,
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          branch: { select: { name: true } },
          reservation: {
            select: {
              bookingReference: true,
              guest: { select: { fullName: true } },
            },
          },
          packageReservation: {
            select: {
              id: true,
              visitDate: true,
              package: { select: { name: true } },
              guest: { select: { fullName: true } },
            },
          },
          eventReservation: {
            select: {
              id: true,
              title: true,
              guest: { select: { fullName: true } },
            },
          },
          refunds: { select: { amount: true, reason: true, refundedAt: true } },
        },
      }),
      prisma.branch.findMany({
        where: { ...branchFilter, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currency: true },
      }),
      prisma.reservation.findMany({
        where: { ...branchWhere, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          branchId: true,
          bookingReference: true,
          totalAmount: true,
          currency: true,
          guest: { select: { fullName: true } },
          branch: { select: { name: true } },
          payments: {
            where: { status: { in: ["PAID", "PARTIALLY_REFUNDED"] } },
            select: { amount: true, refunds: { select: { amount: true } } },
          },
        },
      }),
      prisma.packageReservation.findMany({
        where: { ...branchWhere, status: { notIn: ["CANCELLED", "REJECTED"] } },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          branchId: true,
          visitDate: true,
          totalAmount: true,
          guest: { select: { fullName: true } },
          package: { select: { name: true } },
          branch: { select: { name: true, currency: true } },
          payments: {
            where: { status: { in: ["PAID", "PARTIALLY_REFUNDED"] } },
            select: { amount: true, refunds: { select: { amount: true } } },
          },
        },
      }),
      prisma.eventReservation.findMany({
        where: {
          ...branchWhere,
          status: { in: ["QUOTED", "CONFIRMED"] },
          quotedPrice: { not: null },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          branchId: true,
          title: true,
          quotedPrice: true,
          guest: { select: { fullName: true } },
          branch: { select: { name: true, currency: true } },
          payments: {
            where: { status: { in: ["PAID", "PARTIALLY_REFUNDED"] } },
            select: { amount: true, refunds: { select: { amount: true } } },
          },
        },
      }),
    ]);

    const outstandingReservations = reservations
      .map((reservation) => {
        const received = reservation.payments.reduce((sum, payment) => {
          const refunded = payment.refunds.reduce(
            (refundSum, refund) => refundSum.plus(refund.amount),
            new Prisma.Decimal(0),
          );
          return sum.plus(payment.amount.minus(refunded));
        }, new Prisma.Decimal(0));
        const due = new Prisma.Decimal(reservation.totalAmount)
          .minus(received)
          .toDecimalPlaces(2);
        return {
          id: reservation.id,
          branchId: reservation.branchId,
          branchName: reservation.branch.name,
          bookingReference: reservation.bookingReference,
          guestName: reservation.guest.fullName,
          due: due.toString(),
          currency: reservation.currency,
        };
      })
      .filter((reservation) => Number(reservation.due) > 0);
    const packageOutstanding = packageReservations
      .map((reservation) => {
        const received = reservation.payments.reduce((sum, payment) => {
          const refunded = payment.refunds.reduce(
            (refundSum, refund) => refundSum.plus(refund.amount),
            new Prisma.Decimal(0),
          );
          return sum.plus(payment.amount.minus(refunded));
        }, new Prisma.Decimal(0));
        const due = new Prisma.Decimal(reservation.totalAmount)
          .minus(received)
          .toDecimalPlaces(2);
        return {
          id: `package:${reservation.id}`,
          bookingType: "PACKAGE",
          branchId: reservation.branchId,
          branchName: reservation.branch.name,
          bookingReference: `PD-${reservation.id.slice(-8).toUpperCase()}`,
          guestName: reservation.guest.fullName,
          due: due.toString(),
          currency: reservation.branch.currency,
        };
      })
      .filter((reservation) => Number(reservation.due) > 0);
    const eventOutstanding = eventReservations
      .map((reservation) => {
        const received = reservation.payments.reduce((sum, payment) => {
          const refunded = payment.refunds.reduce(
            (refundSum, refund) => refundSum.plus(refund.amount),
            new Prisma.Decimal(0),
          );
          return sum.plus(payment.amount.minus(refunded));
        }, new Prisma.Decimal(0));
        const due = new Prisma.Decimal(reservation.quotedPrice ?? 0)
          .minus(received)
          .toDecimalPlaces(2);
        return {
          id: `event:${reservation.id}`,
          bookingType: "EVENT",
          branchId: reservation.branchId,
          branchName: reservation.branch.name,
          bookingReference: `EV-${reservation.id.slice(-8).toUpperCase()}`,
          guestName: reservation.guest.fullName,
          due: due.toString(),
          currency: reservation.branch.currency,
        };
      })
      .filter((reservation) => Number(reservation.due) > 0);

    return NextResponse.json({
      branches,
      outstandingReservations: [
        ...outstandingReservations,
        ...packageOutstanding,
        ...eventOutstanding,
      ],
      payments: payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount.toString(),
        currency: payment.currency,
        method: payment.method,
        status: payment.status,
        reference: payment.reference,
        notes: payment.notes,
        createdAt: payment.createdAt,
        paidAt: payment.paidAt,
        branch: payment.branch,
        reservation: payment.reservation
          ? {
              bookingReference: payment.reservation.bookingReference,
              guestName: payment.reservation.guest.fullName,
            }
          : payment.packageReservation
            ? {
                bookingReference: `PD-${payment.packageReservation.id.slice(-8).toUpperCase()} · ${payment.packageReservation.package.name}`,
                guestName: payment.packageReservation.guest.fullName,
              }
            : payment.eventReservation
              ? {
                  bookingReference: `EV-${payment.eventReservation.id.slice(-8).toUpperCase()} · ${payment.eventReservation.title}`,
                  guestName: payment.eventReservation.guest.fullName,
                }
              : null,
        refunds: payment.refunds.map((refund) => ({
          amount: refund.amount.toString(),
          reason: refund.reason,
          refundedAt: refund.refundedAt,
        })),
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "The local database could not load payment records." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user)
    return NextResponse.json(
      { error: "Sign in to record a payment." },
      { status: 401 },
    );
  if (!canUsePayments(user.role))
    return NextResponse.json(
      { error: "You do not have permission to record payments." },
      { status: 403 },
    );

  const parsed = paymentSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      {
        error: "Enter a valid branch, amount, payment method, and request key.",
      },
      { status: 400 },
    );
  const reservationId = parsed.data.reservationId || undefined;
  const packageReservationId = parsed.data.packageReservationId || undefined;
  const eventReservationId = parsed.data.eventReservationId || undefined;
  const amount = new Prisma.Decimal(parsed.data.amount);
  if (amount.lte(0))
    return NextResponse.json(
      { error: "Payment amount must be greater than zero." },
      { status: 400 },
    );
  if (!canAccessBranch(user, parsed.data.branchId))
    return NextResponse.json(
      { error: "This branch is outside your access." },
      { status: 403 },
    );

  try {
    const previous = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey: parsed.data.idempotencyKey },
      select: {
        type: true,
        payment: {
          select: {
            id: true,
            branchId: true,
            reservationId: true,
            packageReservationId: true,
            eventReservationId: true,
          },
        },
      },
    });
    if (previous) {
      const sameTarget =
        previous.payment.reservationId === reservationId &&
        previous.payment.packageReservationId === packageReservationId &&
        previous.payment.eventReservationId === eventReservationId;
      if (
        previous.type !== "CHARGE" ||
        previous.payment.branchId !== parsed.data.branchId ||
        !sameTarget
      )
        return NextResponse.json(
          { error: "This request key has already been used." },
          { status: 409 },
        );
      return NextResponse.json({ paymentId: previous.payment.id });
    }

    const payment = await prisma.$transaction(
      async (tx) => {
        const lockKey =
          reservationId ??
          packageReservationId ??
          eventReservationId ??
          parsed.data.branchId;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const branch = await tx.branch.findFirst({
          where: { id: parsed.data.branchId, isActive: true },
          select: { id: true, currency: true },
        });
        if (!branch) throw new Error("BRANCH_UNAVAILABLE");

        let total: Prisma.Decimal | null = null;
        if (reservationId) {
          const reservation = await tx.reservation.findFirst({
            where: {
              id: reservationId,
              branchId: branch.id,
              status: { notIn: ["CANCELLED", "NO_SHOW"] },
            },
            select: { totalAmount: true },
          });
          if (!reservation) throw new Error("BOOKING_UNAVAILABLE");
          total = new Prisma.Decimal(reservation.totalAmount);
        } else if (packageReservationId) {
          const reservation = await tx.packageReservation.findFirst({
            where: {
              id: packageReservationId,
              branchId: branch.id,
              status: { notIn: ["CANCELLED", "REJECTED"] },
            },
            select: { totalAmount: true },
          });
          if (!reservation) throw new Error("BOOKING_UNAVAILABLE");
          total = new Prisma.Decimal(reservation.totalAmount);
        } else if (eventReservationId) {
          const reservation = await tx.eventReservation.findFirst({
            where: {
              id: eventReservationId,
              branchId: branch.id,
              status: { in: ["QUOTED", "CONFIRMED"] },
              quotedPrice: { not: null },
            },
            select: { quotedPrice: true },
          });
          if (!reservation?.quotedPrice) throw new Error("BOOKING_UNAVAILABLE");
          total = new Prisma.Decimal(reservation.quotedPrice);
        }

        if (total) {
          const payments = await tx.payment.findMany({
            where: {
              status: { in: ["PAID", "PARTIALLY_REFUNDED"] },
              ...(reservationId ? { reservationId } : {}),
              ...(packageReservationId ? { packageReservationId } : {}),
              ...(eventReservationId ? { eventReservationId } : {}),
            },
            select: { amount: true, refunds: { select: { amount: true } } },
          });
          const received = payments.reduce((sum, current) => {
            const refunded = current.refunds.reduce(
              (refundSum, refund) => refundSum.plus(refund.amount),
              new Prisma.Decimal(0),
            );
            return sum.plus(current.amount.minus(refunded));
          }, new Prisma.Decimal(0));
          if (amount.gt(total.minus(received)))
            throw new Error("PAYMENT_EXCEEDS_BALANCE");
        }

        return tx.payment.create({
          data: {
            reservationId,
            packageReservationId,
            eventReservationId,
            branchId: branch.id,
            recordedById: user.id,
            amount,
            currency: branch.currency,
            method: parsed.data.method,
            status: "PAID",
            reference: parsed.data.reference || null,
            notes: parsed.data.notes || null,
            paidAt: new Date(),
            transactions: {
              create: {
                recordedById: user.id,
                type: "CHARGE",
                amount,
                reference: parsed.data.reference || null,
                idempotencyKey: parsed.data.idempotencyKey,
              },
            },
          },
          select: { id: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return NextResponse.json({ paymentId: payment.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "BRANCH_UNAVAILABLE")
      return NextResponse.json(
        { error: "This branch is not available for payment recording." },
        { status: 404 },
      );
    if (message === "BOOKING_UNAVAILABLE")
      return NextResponse.json(
        { error: "This booking is not available for payment recording." },
        { status: 404 },
      );
    if (message === "PAYMENT_EXCEEDS_BALANCE")
      return NextResponse.json(
        { error: "This amount exceeds the remaining booking balance." },
        { status: 409 },
      );
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const previous = await prisma.paymentTransaction
        .findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          select: {
            type: true,
            payment: {
              select: {
                id: true,
                branchId: true,
                reservationId: true,
                packageReservationId: true,
                eventReservationId: true,
              },
            },
          },
        })
        .catch(() => null);
      const sameTarget = Boolean(
        previous &&
        previous.payment.reservationId === reservationId &&
        previous.payment.packageReservationId === packageReservationId &&
        previous.payment.eventReservationId === eventReservationId,
      );
      if (
        previous?.type === "CHARGE" &&
        previous.payment.branchId === parsed.data.branchId &&
        sameTarget
      )
        return NextResponse.json({ paymentId: previous.payment.id });
      return NextResponse.json(
        {
          error: "This payment request conflicts with an existing transaction.",
        },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return NextResponse.json(
        {
          error:
            "The balance changed while recording. Refresh the ledger and try again.",
        },
        { status: 409 },
      );
    return NextResponse.json(
      { error: "The local database could not record this payment." },
      { status: 503 },
    );
  }
}
