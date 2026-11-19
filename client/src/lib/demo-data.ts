import { demoCharges } from "@shared/demo-catalogue";
export { artists, venue, type Artist, type Venue } from "@shared/demo-catalogue";

export const quote = {
  reference: "RZ-2411",
  validUntil: "18 Nov 2026 · 18:00 IST",
  venueFee: 18000,
  artistFee: 12500,
  ...demoCharges,
  // 50% of pre-tax total (venue + artist + production + platform = 33,270)
  deposit: 16635,
  terms: "Deposit is 50% of the pre-tax booking total. Remaining balance is due 48 hours before the event. Free cancellation until 18 Nov, 18:00 IST.",
};

export const schedule = [
  ["15:30", "Venue access", "Amber Courtyard team opens the rooftop and hands over the stage area."],
  ["16:00", "Setup + styling", "Aarav loads in. Cake table and 25 guest seats are set."],
  ["17:00", "Sound check", "One vocal mic, DI box and acoustic amp checked at low volume."],
  ["18:30", "Guests arrive", "Welcome drinks and cake moment before the first set."],
  ["19:00", "Aarav Mehta live", "Two 40-minute acoustic sets with a short break."],
  ["21:30", "Wrap-up", "Artist load-out and venue reset."],
];

export const heroImages = {
  hero: "/manus-storage/async-images/QcgR6tbVUK0xoYV3YVen95/image-1.webp",
  artist: "/manus-storage/async-images/QcgR6tbVUK0xoYV3YVen95/image-2.webp",
};
