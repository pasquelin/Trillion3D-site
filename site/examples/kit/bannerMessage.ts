/** How long an announcement of an example keeps its tooltip shown, in its frame or in its page. */
export const ANNOUNCEMENT_MS = 5000

/** The widest a tooltip of the banner grows, kept a margin inside the screen. */
export const TOOLTIP_MAX_WIDTH = 'min(20rem, calc(100vw - 1rem))'

/** What an example's frame tells the site's page of it about its banner (`banner.ts`): the title
 *  and the line shown, the engine issue a parked example waits for — its line and its address —
 *  and whether it is an announcement, which shows the tooltip for a moment. */
export interface BannerMessage {
  type: 'trillion3d:banner'
  title: string
  line: string
  waiting?: { text: string; href: string }
  announced: boolean
}
