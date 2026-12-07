import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, MapPin, Menu, Sparkles } from "lucide-react";
import { BookingWidget } from "@/components/public/booking-widget";
import { EventInquiryForm } from "@/components/public/event-inquiry-form";
import { ReviewsSection } from "@/components/public/reviews-section";

const experiences = [
  {
    number: "01",
    title: "A private pool",
    description: "Make an afternoon of the water, the view, and time together.",
    image: "/images/arden-madawala.png",
    imageAlt: "A still pool beside a tropical villa garden",
    label: "POOL DAYS",
  },
  {
    number: "02",
    title: "Room to settle in",
    description:
      "A two-floor home with space to stay awhile and find your own pace.",
    image: "/images/arden-villa-hero.png",
    imageAlt: "A quiet villa retreat surrounded by green hills",
    label: "PRIVATE STAYS",
  },
  {
    number: "03",
    title: "Gather beneath the trees",
    description:
      "A rooftop cabana and thoughtful corners for the people who matter.",
    image: "/images/arden-gathering.png",
    imageAlt: "An open-air timber cabana overlooking the hills",
    label: "GATHERINGS",
  },
];

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      className={`brand${light ? " brand-light" : ""}`}
      href="#home"
      aria-label="Arden Villa home"
    >
      <span className="brand-mark" aria-hidden="true">
        A
      </span>
      <span className="brand-copy">
        <span className="brand-name">ARDEN VILLA</span>
        <span className="brand-caption">PRIVATE ESCAPES · KANDY</span>
      </span>
    </Link>
  );
}

export function ArdenVillaHomepage() {
  return (
    <main id="home">
      <header className="site-header">
        <Brand />
        <nav className="desktop-nav" aria-label="Main navigation">
          <a href="#story">The villa</a>
          <a href="#branches">Our places</a>
          <a href="#experiences">Experiences</a>
          <a href="#gatherings">Gatherings</a>
        </nav>
        <details className="mobile-nav">
          <summary aria-label="Open navigation">
            <Menu aria-hidden="true" />
          </summary>
          <nav aria-label="Mobile navigation">
            <a href="#story">The villa</a>
            <a href="#branches">Our places</a>
            <a href="#experiences">Experiences</a>
            <a href="#gatherings">Gatherings</a>
            <a href="#contact">Contact</a>
          </nav>
        </details>
        <a className="header-cta" href="#plan">
          Plan your visit <ArrowRight aria-hidden="true" />
        </a>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <Image
          src="/images/arden-villa-hero.png"
          alt="Concept image of a private villa pool and tropical garden in the hills near Kandy"
          fill
          priority
          sizes="100vw"
          className="hero-image"
        />
        <div className="hero-scrim" />
        <div className="hero-content">
          <p className="eyebrow eyebrow-light">
            <span /> PRIVATE ESCAPES · NEAR KANDY
          </p>
          <h1 id="hero-title">
            Escape to luxury.
            <br />
            <em>Experience Arden Villa.</em>
          </h1>
          <p className="hero-description">
            Your private destination for relaxation, celebrations and
            unforgettable moments near Kandy.
          </p>
          <a className="hero-link" href="#plan">
            Find your kind of day <ArrowDown aria-hidden="true" />
          </a>
        </div>
        <div className="hero-caption">
          <span>ARDEN VILLA</span>
          <span>VISUAL CONCEPT · NOT PROPERTY PHOTOGRAPHY</span>
        </div>
        <div className="hero-index" aria-hidden="true">
          <span>01</span>
          <span className="hero-index-line" />
          <span>03</span>
        </div>
      </section>

      <section
        className="booking-section"
        id="plan"
        aria-labelledby="booking-title"
      >
        <div className="booking-intro">
          <p className="eyebrow">A MOMENT, MADE YOURS</p>
          <h2 id="booking-title">Begin with a date.</h2>
          <p>
            Choose a stay, a poolside afternoon or a day-out package. We&apos;ll
            help you shape the rest.
          </p>
        </div>
        <BookingWidget />
      </section>

      <section className="story-section" id="story">
        <div className="story-side">
          <p className="eyebrow eyebrow-light">
            A LITTLE CLOSER TO WHAT MATTERS
          </p>
          <h2>
            Somewhere to
            <br />
            <em>come back to you.</em>
          </h2>
          <a className="text-link text-link-light" href="#experiences">
            Discover the feeling <ArrowRight aria-hidden="true" />
          </a>
        </div>
        <div className="story-copy">
          <p className="story-lead">
            At Arden Villa, a day by the pool can become a family gathering, a
            quiet stay, or the beginning of a celebration.
          </p>
          <p>
            Find your own pace in the hills around Kandy. Make room for a long
            lunch, an unhurried swim, and the people you came to be with.
          </p>
          <div className="story-facts">
            <div>
              <span className="fact-number">02</span>
              <span className="fact-label">PLACES AROUND KANDY</span>
            </div>
            <div>
              <span className="fact-number">01</span>
              <span className="fact-label">DAY AT A TIME</span>
            </div>
            <div>
              <span className="fact-number">∞</span>
              <span className="fact-label">WAYS TO GATHER</span>
            </div>
          </div>
        </div>
      </section>

      <section className="branches-section section-pad" id="branches">
        <div className="section-heading">
          <div>
            <p className="eyebrow">TWO DESTINATIONS, ONE FEELING</p>
            <h2>Find your Arden.</h2>
          </div>
          <p className="section-aside">
            Two places around Kandy, each with its own way to slow down.
          </p>
        </div>
        <div className="branch-grid">
          <article className="branch-card">
            <div className="branch-photo">
              <Image
                src="/images/arden-madawala.png"
                alt="Illustrative poolside view for the Madawala location"
                fill
                sizes="(max-width: 760px) 100vw, 50vw"
              />
              <span className="image-note">ILLUSTRATIVE IMAGE</span>
              <span className="branch-number">01 / 02</span>
            </div>
            <div className="branch-info">
              <div>
                <p className="eyebrow">KANDY · SRI LANKA</p>
                <h3>Madawala</h3>
              </div>
              <a
                href="#plan"
                className="round-link"
                aria-label="Plan a visit to Madawala"
              >
                <ArrowRight aria-hidden="true" />
              </a>
            </div>
            <p className="branch-address">
              <MapPin aria-hidden="true" /> 32/1, Pihilla Dheniya, Madawala
              Bazaar
            </p>
          </article>
          <article className="branch-card">
            <div className="branch-photo">
              <Image
                src="/images/arden-gathering.png"
                alt="Illustrative cabana view for the Akurana location"
                fill
                sizes="(max-width: 760px) 100vw, 50vw"
              />
              <span className="image-note">ILLUSTRATIVE IMAGE</span>
              <span className="branch-number">02 / 02</span>
            </div>
            <div className="branch-info">
              <div>
                <p className="eyebrow">KANDY · SRI LANKA</p>
                <h3>Akurana</h3>
              </div>
              <a
                href="#plan"
                className="round-link"
                aria-label="Plan a visit to Akurana"
              >
                <ArrowRight aria-hidden="true" />
              </a>
            </div>
            <p className="branch-address">
              <MapPin aria-hidden="true" /> A little way from the city, close to
              what matters.
            </p>
          </article>
        </div>
        <p className="disclaimer">
          Branch details and imagery shown here are illustrative. Please confirm
          location-specific amenities and availability with the Arden Villa
          team.
        </p>
      </section>

      <section className="experiences-section section-pad" id="experiences">
        <div className="section-heading">
          <div>
            <p className="eyebrow">CHOOSE HOW YOU GATHER</p>
            <h2>A day that feels like yours.</h2>
          </div>
          <p className="section-aside">
            From a poolside afternoon to a celebration beneath the trees.
          </p>
        </div>
        <div className="experience-grid">
          {experiences.map((experience) => (
            <article className="experience-card" key={experience.number}>
              <div className="experience-image">
                <Image
                  src={experience.image}
                  alt={experience.imageAlt}
                  fill
                  sizes="(max-width: 760px) 100vw, 33vw"
                />
                <span className="image-note">ILLUSTRATIVE IMAGE</span>
                <span className="experience-number">{experience.number}</span>
              </div>
              <p className="eyebrow">{experience.label}</p>
              <h3>{experience.title}</h3>
              <p className="experience-description">{experience.description}</p>
              <a
                className="text-link"
                href={experience.number === "03" ? "#gatherings" : "#plan"}
              >
                Explore this experience <ArrowRight aria-hidden="true" />
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="pool-note" id="pool-information">
        <div className="pool-note-icon">
          <Sparkles aria-hidden="true" />
        </div>
        <div className="pool-note-copy">
          <p className="eyebrow eyebrow-light">A NOTE FOR YOUR VISIT</p>
          <h2>Simple, thoughtful details.</h2>
          <p>
            Pool and day-out packages show their current rates and operating
            hours when you choose a location. Other branch rules and
            availability are managed by the Arden Villa team.
          </p>
        </div>
        <a className="pool-note-link" href="#plan">
          Start planning <ArrowRight aria-hidden="true" />
        </a>
      </section>

      <section
        className="events-section section-pad"
        id="gatherings"
        aria-labelledby="events-title"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">MAKE THE MOMENT YOURS</p>
            <h2 id="events-title">Gather here.</h2>
          </div>
          <p className="section-aside">
            A birthday, a family gathering, or a day worth celebrating. Tell us
            what you have in mind and we&apos;ll help shape the details.
          </p>
        </div>
        <EventInquiryForm />
      </section>

      <ReviewsSection />

      <section className="final-cta section-pad">
        <div>
          <p className="eyebrow">THE NEXT DAY CAN BE YOURS</p>
          <h2>
            Make a little room
            <br />
            <em>for together.</em>
          </h2>
        </div>
        <div className="final-cta-action">
          <p>
            Two locations near Kandy. Poolside moments, stays and private
            gatherings.
          </p>
          <a className="dark-button" href="#plan">
            Explore a date <ArrowRight aria-hidden="true" />
          </a>
        </div>
      </section>

      <footer className="site-footer" id="contact">
        <div className="footer-main">
          <div className="footer-brand">
            <Brand light />
            <p>
              A private destination for slower days and good company, near
              Kandy, Sri Lanka.
            </p>
          </div>
          <div>
            <p className="footer-label">EXPLORE</p>
            <a href="#story">The villa</a>
            <a href="#branches">Our places</a>
            <a href="#experiences">Experiences</a>
          </div>
          <div>
            <p className="footer-label">VISIT</p>
            <span>32/1, Pihilla Dheniya</span>
            <span>Madawala Bazaar, Kandy</span>
            <span>Sri Lanka</span>
          </div>
          <div>
            <p className="footer-label">PLAN A VISIT</p>
            <a href="#plan">Choose a date</a>
            <Link href="/register">Create a guest account</Link>
            <span>Availability to be confirmed</span>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Arden Villa</span>
          <span>
            Concept imagery is illustrative and not a photograph of the
            properties.
          </span>
          <a href="#home">Back to top ↑</a>
        </div>
      </footer>
    </main>
  );
}
