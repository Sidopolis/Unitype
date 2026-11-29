import { useState } from "react";
import { Link } from "wouter";
import { SiteChrome } from "@/components/SiteChrome";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { emptyBooking, sessionKeys, writeBooking, writeJsonSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const eventDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "UTC" });

export default function Account() {
  const events = trpc.account.myEvents.useQuery(undefined, { retry: false, gcTime: 0 });
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      const result = await authClient.signOut();
      if (result.error) throw result.error;
      for (const key of Object.values(sessionKeys)) writeJsonSession(key, null);
      writeBooking("", emptyBooking());
      window.location.replace("/");
    } catch (error) {
      setSignOutError(authErrorMessage(error, "Could not sign out. Please try again."));
      setSigningOut(false);
    }
  }

  return <SiteChrome>
    <section className="section-pad mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl">My events</h1>
        <button className="outline-button" disabled={signingOut} onClick={signOut}>
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </header>
      {signOutError && <p role="alert">{signOutError}</p>}
      {events.isLoading && <p role="status">Loading your events…</p>}
      {events.isError && <div role="alert">
        {events.error.data?.code === "UNAUTHORIZED"
          ? <Link className="link-button" href="/login?returnTo=%2Faccount">Sign in to view your events</Link>
          : <><p>Your events could not be loaded.</p><button className="link-button" onClick={() => void events.refetch()}>Try again</button></>}
      </div>}
      {events.isSuccess && (events.data.length === 0
        ? <div><p>You have no saved events yet.</p><Link className="link-button" href="/#search">Plan an event</Link></div>
        : <ul className="space-y-4">{events.data.map(event => <li key={event.id} className="event-summary-card">
          <h2 className="text-2xl">{event.occasion}</h2>
          <p>{event.city} · {eventDate.format(new Date(event.date + "T00:00:00Z"))}{event.time && " · " + event.time} · {event.guestCount} guests</p>
          <dl>
            <div><dt>Availability</dt><dd>{event.availability ?? "No request yet"}</dd></div>
            <div><dt>Latest quote</dt><dd>{event.quote
              ? (event.quote.status === "sent" && event.quote.validUntil.getTime() <= Date.now() ? "expired" : event.quote.status)
              : "No quote yet"}</dd></div>
            {event.quote && <div><dt>Quoted deposit</dt><dd>{rupees.format(event.quote.depositPaise / 100)}</dd></div>}
            {event.booking && <div><dt>{event.booking.paymentMode === "sandbox" ? "Sandbox booking" : "Booking"}</dt>
              <dd>{event.booking.status.replaceAll("_", " ")} · {event.booking.id}</dd></div>}
          </dl>
        </li>)}</ul>)}
    </section>
  </SiteChrome>;
}
