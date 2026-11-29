import { formatEventDate } from "@shared/dates";
import { ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, Clock3, CreditCard, Info, MapPin, ShieldCheck, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { SiteChrome, RouteIntro } from "@/components/SiteChrome";
import { BookingStepper } from "@/components/BookingStepper";
import { Button } from "@/components/ui/button";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

import {
  readBriefSession,
  readIdSession,
  readBooking,
  writeBooking,
  bookingIdentity,
  emptyBooking,
  accessibleBookingStage,
  stageOrder,
  type BookingStage as Stage,
  type BookingProgress,
  type BookingQuote,
  sessionKeys,
  writeBriefSession,
  type EventBrief,
} from "@/lib/session";
import { trpc } from "@/lib/trpc";

type Catalogue = inferRouterOutputs<AppRouter>["catalogue"]["list"];
type Venue = Catalogue["venues"][number];
type Artist = Catalogue["artists"][number];

const stageLabels: Record<Stage, string> = {
  event: "Your event",
  availability: "Availability",
  quote: "Quote",
  payment: "Deposit",
  confirmation: "Sandbox receipt",
};

const stageFromLocation = (location: string): Stage =>
  location.startsWith("/confirmation")
    ? "confirmation"
    : location.startsWith("/payment") || location.includes("stage=deposit")
      ? "payment"
      : location.startsWith("/quote")
        ? "quote"
        : location.startsWith("/availability") || location.includes("stage=availability")
          ? "availability"
          : "event";

const pathForStage = (stage: Stage) =>
  stage === "event"
    ? "/event/birthday-25"
    : stage === "availability"
      ? "/availability/birthday-25"
      : stage === "quote"
        ? "/quote/rz-2411"
        : stage === "payment"
          ? "/payment/rz-2411"
          : "/confirmation/rz-2411";

const formatINR = (value: number) => `₹${value.toLocaleString("en-IN")}`;
function quoteTotal(quote: BookingQuote) {
  return (quote.venueFeePaise + quote.artistFeePaise + quote.productionFeePaise + quote.platformFeePaise + quote.taxPaise) / 100;
}

export default function BookingPage() {
  const catalogue = trpc.catalogue.list.useQuery(undefined, { retry: 1 });
  const venueId = readIdSession(sessionKeys.venue);
  const artistId = readIdSession(sessionKeys.artist);
  const venue = catalogue.data?.venues.find(item => item.id === venueId);
  const artist = catalogue.data?.artists.find(item => item.id === artistId);

  if (catalogue.isLoading) return <SiteChrome><p className="section-pad" role="status">Loading your selections…</p></SiteChrome>;
  if (catalogue.isError) return <SiteChrome><section className="section-pad">
    <p role="alert">We could not load the partner catalogue.</p>
    <Button onClick={() => catalogue.refetch()}>Try again</Button>
  </section></SiteChrome>;
  if (!venue || !artist) return <SiteChrome><section className="section-pad">
    <h1>Choose your event partners</h1>
    <p>Select a published venue and artist to start your request.</p>
    <a className="primary-button" href="/">Browse venues and artists</a>
  </section></SiteChrome>;
  return <BookingJourney key={JSON.stringify([venue.id, artist.id])} venue={venue} selectedArtist={artist} />;
}

function BookingJourney({ venue, selectedArtist }: { venue: Venue; selectedArtist: Artist }) {
  const [location, navigate] = useLocation();
  const requested = stageFromLocation(location + window.location.search);
  const [brief, setBrief] = useState(readBriefSession);
  const identity = bookingIdentity(brief, venue.id, selectedArtist.id);
  const [progress, setProgress] = useState(() => readBooking(identity));
  const [busy, setBusy] = useState(false);
  const [paymentState, setPaymentState] = useState<"idle" | "failed" | "cancelled">("idle");
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(false);
  const inFlight = useRef(false);

  const createDraft = trpc.marketplace.createDraft.useMutation();
  const requestAvailability = trpc.marketplace.requestAvailability.useMutation();
  const utils = trpc.useUtils();
  const availability = trpc.marketplace.getAvailability.useQuery(
    { eventPlanId: progress.eventPlanId ?? "" },
    {
      enabled: Boolean(progress.eventPlanId),
      retry: 1,
      refetchInterval: query =>
        ["pending", "submitted", "available"].includes(query.state.data?.status ?? "") ? 5000 : false,
    },
  );
  const response = availability.data;
  let status = response?.status ?? "draft";
  if (response?.expiresAt && new Date(response.expiresAt).getTime() <= Date.now() && ["pending", "available"].includes(status)) {
    status = "expired";
  }
  const canReview = availability.isSuccess && (status === "available" || (import.meta.env.DEV && status === "pending"));
  const readingStatus = Boolean(progress.eventPlanId) && availability.isLoading;

  const createQuote = trpc.marketplace.createQuote.useMutation();
  const recordPayment = trpc.marketplace.recordSandboxPayment.useMutation();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const update = (next: BookingProgress) => {
    if (!mounted.current) return;
    writeBooking(identity, next);
    setProgress(next);
  };

  function changeBrief(next: EventBrief) {
    writeBriefSession(next);
    writeBooking(bookingIdentity(next, venue.id, selectedArtist.id), emptyBooking());
    setBrief(next);
    setProgress(emptyBooking());
    setPaymentState("idle");
    setError(null);
  }

  const permitted = !import.meta.env.DEV && stageOrder.indexOf(requested) > 2 ? "quote" : requested;
  const stage = accessibleBookingStage(permitted, { ...progress, available: canReview || Boolean(import.meta.env.DEV && progress.bookingId) });
  useEffect(() => {
    if (!readingStatus && requested !== stage) navigate(pathForStage(stage), { replace: true });
  }, [requested, stage, navigate, readingStatus]);

  const go = (next: Stage) => {
    setError(null);
    navigate(pathForStage(next));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const goBack = () => {
    if (stage === "event") navigate("/");
    else go(stageOrder[stageOrder.indexOf(stage) - 1]);
  };

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : "The request could not be completed. Please retry.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const submitAvailability = () => run(async () => {
    let eventPlanId = progress.eventPlanId;
    if (!eventPlanId) {
      const result = await createDraft.mutateAsync({
        occasion: brief.occasion, city: brief.city, eventDate: brief.date, eventTime: brief.time,
        guestCount: brief.guests, budgetPaise: Math.round(brief.budget * 100), style: brief.style,
        selectedVenueId: venue.id, selectedArtistId: selectedArtist.id,
      });
      if (!mounted.current) return;
      eventPlanId = result.eventPlanId;
      update({ ...progress, eventPlanId });
    }
    await requestAvailability.mutateAsync({ eventPlanId, venueId: venue.id, artistId: selectedArtist.id });
    update({ ...emptyBooking(), eventPlanId });
    await utils.marketplace.getAvailability.invalidate({ eventPlanId });
  });

  const reviewQuote = () => run(async () => {
    if (!progress.eventPlanId || !canReview) return;
    if (!progress.quote || (!progress.bookingId && Date.parse(progress.quote.validUntil) <= Date.now())) {
      const issued = await createQuote.mutateAsync({ eventPlanId: progress.eventPlanId });
      if (!mounted.current) return;
      const quote = { ...issued, validUntil: new Date(issued.validUntil).toISOString() };
      update({ ...progress, quote, accepted: false, bookingId: null });
      setPaymentState("idle");
    }
    go("quote");
  });

  function acceptQuote() {
    if (!progress.quote) return;
    if (!progress.bookingId && Date.parse(progress.quote.validUntil) <= Date.now()) {
      void reviewQuote();
      return;
    }
    if (!import.meta.env.DEV) return;
    update({ ...progress, accepted: true });
    go("payment");
  }

  const pay = (outcome: "success" | "failure" | "cancelled") => run(async () => {
    if (!import.meta.env.DEV || !canReview || !progress.accepted || !progress.quote || progress.bookingId) return;
    if (Date.parse(progress.quote.validUntil) <= Date.now()) {
      go("quote");
      setError("This quote has expired. Request a new quote to continue.");
      return;
    }
    const result = await recordPayment.mutateAsync({ quoteId: progress.quote.quoteId, outcome });
    if (!mounted.current) return;
    if (result.status === "succeeded" && result.bookingId) {
      update({ ...progress, bookingId: result.bookingId });
    } else {
      setPaymentState(result.status === "cancelled" ? "cancelled" : "failed");
    }
  });
  const restart = () => {
    update(emptyBooking());
    setPaymentState("idle");
    go("event");
  };

  const stageIndex = stageOrder.indexOf(stage);

  return (
    <SiteChrome>
      <section className="booking-page section-pad">
        <div className="booking-top">
          <button className="back-link" onClick={goBack} disabled={busy}>
            <ArrowLeft size={15} /> Back
          </button>
          <BookingStepper
            steps={(import.meta.env.DEV ? stageOrder : stageOrder.slice(0, 3)).map(item => ({ id: item, label: stageLabels[item] }))}
            currentStep={stageIndex}
            disabled={busy}
            onStepClick={index => { if (!busy) go(stageOrder[index]); }}
          />
          {import.meta.env.DEV && <span className="demo-label">Development sandbox</span>}
        </div>

        {error && (
          <div className="payment-error booking-inline-error" role="alert">
            <Info size={15} /> {error} <button className="link-button" onClick={restart}>Start a fresh request</button>
          </div>
        )}

        {stage === "event" && (
          <EventStage
            brief={brief}
            setBrief={changeBrief}
            selectedArtist={selectedArtist}
            venue={venue}
            go={go}
          />
        )}
        {stage === "availability" && (
          <AvailabilityStage
            state={readingStatus ? "loading" : availability.isError ? "readError" : status}
            retry={() => availability.refetch()}
            canReview={canReview}
            submit={submitAvailability}
            venue={venue}
            review={reviewQuote}
            busy={busy}
            selectedArtist={selectedArtist}
          />
        )}
        {stage === "quote" && progress.quote && <QuoteStage venue={venue} quote={progress.quote} brief={brief} artist={selectedArtist} accept={acceptQuote} busy={busy} />}
        {stage === "payment" && progress.quote && <PaymentStage quote={progress.quote} state={progress.bookingId ? "paid" : paymentState} pay={pay} go={go} busy={busy} />}
        {stage === "confirmation" && progress.quote && progress.bookingId && <ConfirmedBooking venue={venue} quoteId={progress.quote.quoteId} bookingId={progress.bookingId} brief={brief} selectedArtist={selectedArtist} restart={restart} />}
      </section>
    </SiteChrome>
  );
}

function EventStage({
  brief,
  setBrief,
  selectedArtist,
  venue,
  go,
}: {
  brief: EventBrief;
  setBrief: (brief: EventBrief) => void;
  selectedArtist: Artist;
  venue: Venue;
  go: (stage: Stage) => void;
}) {
  return (
    <div className="route-content">
      <RouteIntro
        eyebrow="Step 01 · Your event"
        title="Shape the evening"
        accent="in a few good lines."
        description="One working brief carries your date, guest count and sound into every request and quote."
      />
      <div className="route-two-col">
        <article className="paper-card route-card">
          <div className="route-card-label">
            <span className="demo-label">EVENT BRIEF</span>
            <span className="editable-note">Editable</span>
          </div>
          <h2>{brief.occasion} in {brief.city}</h2>
          <div className="brief-summary">
            <span>
              <MapPin size={15} /> {brief.city}
            </span>
            <span>
              <CalendarDays size={15} /> {formatEventDate(brief.date)}
            </span>
            <span>
              <Users size={15} /> {brief.guests} guests
            </span>
          </div>
          <div className="route-form-grid">
            <label>
              City
              <input value={brief.city} onChange={(event) => setBrief({ ...brief, city: event.target.value })} />
            </label>
            <label>
              Date
              <input type="date" value={brief.date} onChange={(event) => setBrief({ ...brief, date: event.target.value })} />
            </label>
            <label>
              Time slot
              <input value={brief.time} onChange={(event) => setBrief({ ...brief, time: event.target.value })} />
            </label>
            <label>
              Guests
              <input
                type="number"
                min={1}
                value={brief.guests}
                onChange={(event) => setBrief({ ...brief, guests: Number(event.target.value) || 1 })}
              />
            </label>
            <label>
              Style
              <input value={brief.style} onChange={(event) => setBrief({ ...brief, style: event.target.value })} />
            </label>
          </div>
        </article>
        <aside className="paper-card route-card">
          <span className="section-kicker">Your picks</span>
          <h3>
            One room.
            <br />
            One good sound.
          </h3>
          <div className="mini-pick">
            <span>
              <strong>{venue.name}</strong>
              <small>{venue.area}, {venue.city} · {formatINR(venue.pricePaise / 100)} starting price</small>
            </span>
            <CheckCircle2 size={16} />
          </div>
          <div className="mini-pick">
            <span>
              <strong>{selectedArtist.name}</strong>
              <small>{selectedArtist.genre} · {selectedArtist.lineup}</small>
            </span>
            <CheckCircle2 size={16} />
          </div>
          {brief.guests > venue.capacity && <p role="alert">This venue accommodates up to {venue.capacity} guests.</p>}
          <Button className="primary-button full-width" disabled={!brief.city.trim() || !brief.date || !brief.time.trim() || brief.guests > venue.capacity} onClick={() => go("availability")}>
            Request availability <ArrowRight size={15} />
          </Button>
        </aside>
      </div>
    </div>
  );
}

const availabilityCopy: Record<string, [string, string]> = {
  draft: ["Request availability", "Submit the event brief for this venue and artist."],
  loading: ["Checking request status", "Looking up the latest response."],
  pending: ["Awaiting a response", "Your request was submitted. The event date has not been reserved."],
  submitted: ["Request submitted", "The venue and artist have yet to confirm availability."],
  available: ["Availability confirmed", "You can now review the quote for your event."],
  unavailable: ["Partners unavailable", "Return to the event brief to choose another date or select different partners."],
  expired: ["Request expired", "Submit another request to check availability for this date."],
  error: ["Request unsuccessful", "Submit the availability request again."],
  readError: ["Status unavailable", "Retry to check the latest response."],
};

function AvailabilityStage({ state, submit, review, retry, canReview, busy, venue, selectedArtist }: {
  state: string;
  submit: () => void;
  review: () => void;
  retry: () => void;
  canReview: boolean;
  busy: boolean;
  venue: Venue;
  selectedArtist: Artist;
}) {
  const [title, description] = availabilityCopy[state] ?? availabilityCopy.readError;
  return (
    <article className="route-content narrow-route paper-card route-card" aria-live="polite">
      <h1>{title}</h1>
      <p>{venue.name} and {selectedArtist.name}</p>
      <p>{description}</p>
      {canReview && <Button onClick={review} disabled={busy}>{state === "pending" ? "Preview sandbox quote" : "Review quote"}</Button>}
      {["draft", "expired", "error"].includes(state) && <Button onClick={submit} disabled={busy}>{busy ? "Submitting…" : "Submit request"}</Button>}
      {(state === "readError" || !availabilityCopy[state]) && <Button onClick={retry} disabled={busy}>Retry status check</Button>}
    </article>
  );
}

function QuoteStage({ venue, quote, brief, artist, accept, busy }: { venue: Venue; quote: BookingQuote; brief: EventBrief; artist: Artist; accept: () => void; busy: boolean }) {
  return (
    <div className="route-content narrow-route">
      <RouteIntro
        eyebrow="Step 03 · A clear quote"
        title="Everything in the open"
        accent="before you pay."
        description="Review the itemized estimate and the date it expires."
      />
      <article className="paper-card route-card quote-route-card">
        <div className="quote-topline">
          <div>
            <span className="demo-label">QUOTE · {quote.quoteId}</span>
            <h2>{brief.occasion} at {venue.name}</h2>
            <p>
              <CalendarDays size={14} /> {formatEventDate(brief.date)} · {brief.time} · {brief.city}
            </p>
          </div>
          <div className="expiry-badge">
            <Clock3 size={15} />
            <span>
              Valid until
              <br />
              <strong>{new Date(quote.validUntil).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</strong>
            </span>
          </div>
        </div>
        {(
          [
            [venue.name, quote.venueFeePaise / 100],
            [artist.name, quote.artistFeePaise / 100],
            ["Production add-on", quote.productionFeePaise / 100],
            ["Anitype coordination", quote.platformFeePaise / 100],
            ["Taxes", quote.taxPaise / 100],
          ] as const
        ).map(([label, value]) => (
          <div className="quote-line" key={label}>
            <strong>{label}</strong>
            <span>{formatINR(value)}</span>
          </div>
        ))}
        <div className="quote-total">
          <span>Total event estimate</span>
          <strong>{formatINR(quoteTotal(quote))}</strong>
        </div>
        <div className="quote-deposit">
          <span>{import.meta.env.DEV ? "Simulated deposit" : "Quoted deposit"}</span>
          <strong>{formatINR(quote.depositPaise / 100)}</strong>
        </div>
        <p className="quote-terms-inline">
          <Info size={14} /> {import.meta.env.DEV ? "Payment simulations are available in local development." : "Online payment is not yet available. Reviewing this quote does not reserve the date."}
        </p>
        {(import.meta.env.DEV || Date.parse(quote.validUntil) <= Date.now()) && <Button className="primary-button full-width" onClick={accept} disabled={busy}>
          {busy ? "Preparing quote…" : Date.parse(quote.validUntil) <= Date.now() ? "Refresh expired quote" : "Accept quote & continue"} <ArrowRight size={15} />
        </Button>}
      </article>
    </div>
  );
}

function PaymentStage({
  quote,
  state,
  pay,
  go,
  busy,
}: {
  quote: BookingQuote;
  state: "idle" | "failed" | "cancelled" | "paid";
  pay: (outcome: "success" | "failure" | "cancelled") => void;
  go: (stage: Stage) => void;
  busy: boolean;
}) {
  return (
    <div className="route-content narrow-route">
      <RouteIntro
        eyebrow="Step 04 · Sandbox deposit"
        title="Simulate a deposit"
        accent="in the development sandbox."
        description="No real card, UPI or partner account is connected. This is a safe sandbox simulation."
      />
      <article className="paper-card route-card payment-route-card">
        <div className="sandbox-banner">
          <CreditCard size={16} />
          <strong>Sandbox payment · simulated only</strong>
        </div>
        <div className="payment-amount">
          <span>Simulated deposit</span>
          <strong>{formatINR(quote.depositPaise / 100)}</strong>
          <small>for a {formatINR(quoteTotal(quote))} event estimate</small>
        </div>
        {(state === "failed" || state === "cancelled") && (
          <div className="payment-error" role="alert">
            <Info size={15} /> Sandbox payment {state}. Nothing was charged.
          </div>
        )}
        {state === "paid" && (
          <div className="payment-success">
            <CheckCircle2 size={16} /> Deposit recorded in sandbox.{" "}
            <button type="button" onClick={() => go("confirmation")}>
              View confirmation <ArrowRight size={14} />
            </button>
          </div>
        )}
        {state !== "paid" && <div className="payment-actions">
          <Button className="primary-button" onClick={() => pay("success")} disabled={busy}>
            <ShieldCheck size={15} /> {busy ? "Recording…" : "Simulate successful deposit"}
          </Button>
          <button className="link-button" type="button" onClick={() => pay("failure")} disabled={busy}>
            Simulate failure
          </button>
          <button className="link-button" onClick={() => pay("cancelled")} disabled={busy}>Simulate cancellation</button>
        </div>}
      </article>
    </div>
  );
}

function ConfirmedBooking({ venue, quoteId, bookingId, brief, selectedArtist, restart }: {
  venue: Venue; quoteId: string; bookingId: string; brief: EventBrief; selectedArtist: Artist; restart: () => void;
}) {
  const receipt = trpc.marketplace.getConfirmation.useQuery({ quoteId, bookingId }, { retry: false });
  if (receipt.isLoading) return <p role="status">Checking your booking receipt…</p>;
  if (receipt.isError || receipt.data?.status !== "confirmed" || receipt.data.bookingId !== bookingId) {
    return <article className="paper-card route-card">
      <h2>Booking receipt unavailable</h2>
      <p>We could not verify this sandbox deposit. Temporary demo bookings can expire when the server restarts.</p>
      <button className="link-button" onClick={() => receipt.refetch()}>Check receipt again</button>
      <Button onClick={restart}>Start a fresh request</Button>
    </article>;
  }
  return (
    <div className="route-content confirmation-route">
      <div className="success-seal">
        <Check size={25} />
      </div>
      <RouteIntro
        eyebrow="Development sandbox"
        title="Simulation complete"
        accent="Sandbox receipt"
        description="The development server recorded a simulated deposit. No funds moved or partner dates were reserved."
      />
      <article className="paper-card route-card">
        <div className="confirmation-card-head">
          <div>
            <span className="demo-label">REQUEST DETAILS</span>
            <h2>{brief.occasion} in {brief.city}</h2>
            <p>
              <CalendarDays size={14} /> {formatEventDate(brief.date)} · {brief.time} · {brief.city}
            </p>
          </div>
          <span className="confirmed-pill">
            <CheckCircle2 size={14} /> Simulated
          </span>
        </div>
        <div className="confirmation-footer-note">
          <Info size={15} /> Sandbox booking {bookingId} · Payment {receipt.data.paymentId}
        </div>
        <div className="mini-pick">
          <span>
            <strong>{venue.name}</strong>
            <small>{venue.area}, {venue.city} · {formatINR(venue.pricePaise / 100)} starting price</small>
          </span>
          <CheckCircle2 size={16} />
        </div>
        <div className="mini-pick">
          <span>
            <strong>{selectedArtist.name}</strong>
            <small>{selectedArtist.genre} · {selectedArtist.lineup}</small>
          </span>
          <CheckCircle2 size={16} />
        </div>
      </article>
    </div>
  );
}
