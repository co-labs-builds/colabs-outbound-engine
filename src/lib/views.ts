/** Client-safe shapes shared by demo and live data. */
import { NEXT_ACTION, type Classification, type ReplyClass } from "./engine";

export interface ReplyView {
  id: string;
  receivedAt: string;
  snippet: string;
  signal: string;
  winningAngle: string;
  /** Only present in demo data, where replies carry a human label. */
  correct?: boolean;
  hubspotContactId: string;
  prospect: {
    firstName: string;
    lastName: string;
    title: string;
    company: string;
    icp: string;
    opener: string;
    keys: { company_contact_hash: string; linkedin_slug: string; root_domain: string };
  };
  campaign: { id: string; name: string; variant: string };
  classification: Classification;
  writeback: {
    hubspot: { endpoint: string; properties: Record<string, string> };
    attio: { endpoint: string; values: Record<string, unknown> };
  };
}

export function angleFor(variant: string): string {
  if (/v4|case/i.test(variant)) return "case_study_proof";
  if (/v2|scrape/i.test(variant)) return "hiring_signal_stack";
  if (/v3|peer/i.test(variant)) return "peer_question";
  return "static_pitch";
}

export function buildWriteback(args: {
  hubspotContactId: string;
  cls: Classification;
  winningAngle: string;
  experimentId: string;
  variant: string;
  canonicalKey: string;
  linkedinSlug: string;
}): ReplyView["writeback"] {
  const intent: ReplyClass = args.cls.reply_classification;
  return {
    hubspot: {
      endpoint: `PATCH /crm/v3/objects/contacts/${args.hubspotContactId}`,
      properties: {
        ensemble_last_reply_intent: intent,
        ensemble_objection_theme: args.cls.objection_theme,
        ensemble_winning_angle: args.winningAngle,
        ensemble_next_action: NEXT_ACTION[intent],
        ensemble_experiment_id: args.experimentId,
        ensemble_message_variant: args.variant.split(":")[0],
        ensemble_classifier_confidence: args.cls.confidence.toFixed(2),
        ensemble_canonical_key: args.canonicalKey,
      },
    },
    attio: {
      endpoint: "PUT /v2/objects/people/records?matching_attribute=linkedin",
      values: {
        linkedin: args.linkedinSlug ? `https://www.linkedin.com/in/${args.linkedinSlug}` : null,
        ensemble_last_reply_intent: [{ option: intent }],
        ensemble_winning_angle: [{ option: args.winningAngle }],
        ensemble_next_action: NEXT_ACTION[intent],
      },
    },
  };
}
