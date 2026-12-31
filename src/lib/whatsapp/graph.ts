/**
 * Meta Graph API version for every WhatsApp Cloud API call. v21.0 is removed on 21 Jan 2027
 * (https://developers.facebook.com/docs/graph-api/changelog/versions). When Meta announces the
 * end date of this version, move to the newest one and send one real message to check.
 */
export const GRAPH_VERSION = "v27.0";

export function graphMessagesUrl(phoneNumberId: string): string {
  return `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`;
}
