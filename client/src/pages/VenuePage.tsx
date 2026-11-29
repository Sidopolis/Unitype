import { ArrowLeft, ArrowRight, Check, Clock3, MapPin, Users } from "lucide-react";
import { Link, useLocation } from "wouter";
import { SiteChrome, RouteIntro } from "@/components/SiteChrome";
import { Button } from "@/components/ui/button";
import { sessionKeys, writeIdSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { showcaseVenue } from "@/lib/showcase-catalogue";

const money = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export default function VenuePage() {
  const [location, navigate] = useLocation();
  const id = location.split("?")[0].split("/").filter(Boolean).pop();
  const catalogue = trpc.catalogue.list.useQuery();
  const liveVenue = catalogue.data?.venues.find(item => item.id === id);
  const venue = liveVenue ?? (id === showcaseVenue.id ? showcaseVenue : undefined);
  const isSample = !liveVenue && !!venue;

  if (catalogue.isLoading) return <SiteChrome><section className="detail-page section-pad"><p role="status">Loading venue details…</p></section></SiteChrome>;
  if (catalogue.isError) return <SiteChrome><section className="detail-page section-pad"><RouteIntro eyebrow="Catalogue unavailable" title="Venue details" accent="could not be loaded." description="Check your connection and try again." /><button className="link-button" onClick={() => void catalogue.refetch()}>Try again</button></section></SiteChrome>;
  if (!venue) return <SiteChrome><section className="detail-page section-pad"><Link className="back-link" href="/"><ArrowLeft size={15} /> Back to discovery</Link><RouteIntro eyebrow="Venue unavailable" title="This venue" accent="is not currently listed." description="Only venues published in the Rangrez catalogue can be selected." /><Button className="primary-button" onClick={() => navigate("/")}>Browse venues <ArrowRight size={15} /></Button></section></SiteChrome>;

  const addToEvent = () => {
    writeIdSession(sessionKeys.venue, venue.id);
    navigate("/#how-it-works");
  };

  return <SiteChrome>
    <section className="detail-page section-pad">
      <Link className="back-link" href="/"><ArrowLeft size={15} /> Back to discovery</Link>
      <div className="detail-hero">
        <div className="detail-image venue-profile-art">
          {venue.imageUrl?.startsWith("https://") ? <img src={venue.imageUrl} alt={`${venue.name} venue`} /> : <div className="profile-art-placeholder"><MapPin size={28} /><span>{venue.city}</span></div>}
        </div>
        <div className="detail-copy">
          <RouteIntro eyebrow={`Venue · ${venue.type} · ${venue.city}`} title={venue.name} accent="the place for your gathering." description={venue.description || "This venue is adding its full profile. Contact details and availability are confirmed after you send an event brief."} />
          <div className="detail-actions">{isSample ? <span className="section-kicker">Sample preview listing</span> : <Button className="primary-button" onClick={addToEvent}>Add to my event <ArrowRight size={15} /></Button>}</div>
          <div className="detail-stats"><span><Users size={15} /> Up to {venue.capacity.toLocaleString("en-IN")} guests</span><span><MapPin size={15} /> {venue.area}, {venue.city}</span>{venue.minimumHours ? <span><Clock3 size={15} /> {venue.minimumHours} hour minimum</span> : null}</div>
        </div>
      </div>
      <div className="detail-grid">
        <article className="paper-card detail-card"><span className="section-kicker">Venue details</span><h2>Plan with<br /><em>the facts.</em></h2>{venue.amenities?.length ? <ul className="fact-list">{venue.amenities.map(item => <li key={item}><Check size={15} /> {item}</li>)}</ul> : <p>Venue facilities will be added by the partner.</p>}{venue.rules?.length ? <><h3>House rules</h3><ul className="fact-list">{venue.rules.map(item => <li key={item}>{item}</li>)}</ul></> : null}</article>
        <aside className="paper-card detail-card"><span className="section-kicker">Starting price</span><h3>{money(venue.pricePaise)} per event</h3><p>{isSample ? "This is an example listing for the site preview. It is not a real partner offer." : "This is the venue’s published starting price. Final pricing and date availability are confirmed with the venue before any payment."}</p>{!isSample && <Button className="primary-button full-width" onClick={addToEvent}>Add to my event <ArrowRight size={15} /></Button>}<div className="detail-note"><MapPin size={14} /> {venue.area}, {venue.city}</div></aside>
      </div>
    </section>
  </SiteChrome>;
}
