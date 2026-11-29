/** Your own email domains, so your side of a call or thread is never mined as buyer language. */
export function selfDomains() {
  return (process.env.ENSEMBLE_SELF_DOMAINS ?? "").split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
}
