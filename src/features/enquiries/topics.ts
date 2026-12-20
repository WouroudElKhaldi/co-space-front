export const TOPICS = ["booking", "listing", "event", "other"] as const;
export type Topic = (typeof TOPICS)[number];
