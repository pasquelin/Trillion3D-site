/** How long an announcement of an example keeps its tooltip shown, in its frame or in its page. */
export const ANNOUNCEMENT_MS = 5000

/** What an example's frame tells the site's page of it about its banner (`banner.ts`): the title
 *  and the line shown, the line naming the engine issue it waits for (empty for an example that
 *  waits for none), and whether it is an announcement, which shows the tooltip for a moment. */
export interface BannerMessage {
  type: 'trillion3d:banner'
  title: string
  line: string
  waiting: string
  announced: boolean
}
