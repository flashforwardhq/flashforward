// What FlashForward is made of: its tools, the connectors they use, the kinds of Flash tasks, and the
// Marketplace of tools still to come. No business data lives here: that comes from the server.

export type ToolId = 'social' | 'seo' | 'creators';
export type Color = 'purple' | 'blue' | 'green' | 'orange' | 'yellow' | 'red';

/** Something a tool needs: a connector (by id) and why. Optional ones only add to what it can do. */
export interface Need { conn: string; label: string; detail: string; optional?: boolean; /** Any of these connectors will do. */ any?: string[] }
export interface Tool {
  id: ToolId;
  name: string;
  color: Color;
  icon: string;
  line: string;
  steps: string[];
  needs: Need[];
  /** What it makes, for its pages: "posts", "page fixes". */
  makes: string;
  /** Built and doing real work. Until then its page says how it will work. */
  built: boolean;
  on: boolean;
}

export const TOOLS: Tool[] = [
  {
    id: 'social', name: 'Social posts', color: 'purple', icon: 'megaphone', makes: 'posts', built: true, on: true,
    line: 'Posts for you every day, in your voice.',
    steps: [
      'Plans what each post is for (entertain, connect, show, prove, teach, sell) from your goal, 4 weeks ahead',
      'Researches moments coming up, what buyers say and what competitors post, then writes an idea for each day',
      'Makes each post the day before in a style that fits, with your real products, and checks it',
      'You approve, edit or restyle it, and it goes up at its time (or you post it yourself)',
      'Reads how each post did and shifts the plan toward what works',
    ],
    needs: [
      { conn: 'gemini', any: ['gemini', 'openrouter'], label: 'An image maker (Google Gemini or OpenRouter)', detail: 'Makes the pictures. Without it, posts use your product photos and text slides' },
      { conn: 'instagram_api', label: 'Instagram posting', detail: 'Posts what you approve. Without it, you download each post and put it up yourself', optional: true },
      { conn: 'imgbb', label: 'An image host (ImgBB)', detail: 'Holds each slide for an hour while it posts, because Instagram fetches pictures from the web', optional: true },
      { conn: 'instagram', label: 'Instagram in Chrome', detail: 'To study your competitors’ posts', optional: true },
    ],
  },
  {
    id: 'seo', name: 'SEO & AEO', color: 'blue', icon: 'target', makes: 'page fixes', built: true, on: true,
    line: 'Gets you found on Google and named in AI answers.',
    steps: [
      'Audits every page (34 technical, on-page and trust checks), researches keywords, and tracks ChatGPT and Google AI answers',
      'Keeps a daily watch on Search Console, rankings, indexing and directory backlinks',
      'Drafts exact page fixes and new pages in Ready for you. Nothing goes live without your OK',
    ],
    needs: [
      { conn: 'website', label: 'Your website', detail: 'Its code (a folder or GitHub), so approved fixes go live' },
      { conn: 'gsc', label: 'Google Search Console', detail: 'How you rank and get clicks on Google' },
    ],
  },
  {
    id: 'creators', name: 'Creators', color: 'orange', icon: 'play', makes: 'orders', built: true, on: true,
    line: 'Hire a creator’s style, or sell your own.',
    steps: [
      'Hire: see a video style you like, order it with a short brief',
      'The creator’s agent makes it on their computer, with their tools, asking your agent for what it needs from your business',
      'Sell: made something with your agent and AI tools? Flash turns that session into a style others can order',
      'Accept a request and the job runs in the background; it asks you only when it needs your eye',
    ],
    needs: [],
  },
];

export const SOON = [
  { id: 'email', name: 'Email marketing', icon: 'mail', color: 'green' as Color, cat: 'Keep customers', by: 'FlashForward', cost: 'Included',
    line: 'Keeps past customers coming back.', needs: ['Gmail', 'Shopify'],
    steps: [
      'Picks up your new products, best posts and stories',
      'Writes a monthly newsletter, a welcome for first-time buyers and a win-back for quiet customers',
      'You approve, and it sends from your own mailbox',
    ] },
  { id: 'reviews', name: 'Review replies', icon: 'star', color: 'yellow' as Color, cat: 'Win trust', by: 'FlashForward', cost: 'Included',
    line: 'Replies to Google reviews in your tone and holds the angry ones for you.', needs: ['Google Business Profile'],
    steps: ['Reads new reviews on Google and marketplaces', 'Writes a reply in your voice', 'You approve, or it replies on its own to 5-star reviews'] },
  { id: 'blog', name: 'Blog articles', icon: 'file', color: 'blue' as Color, cat: 'Get found', by: 'FlashForward', cost: 'Included',
    line: 'Turns the questions buyers ask AI into articles for your site.', needs: ['Shopify'],
    steps: ['Picks a question buyers ask where you aren’t named', 'Writes an answer-first article from your facts', 'You approve, and it publishes to your store'] },
  { id: 'outreach', name: 'Sales outreach', icon: 'send', color: 'orange' as Color, cat: 'Win customers', by: 'FlashForward', cost: 'Included',
    line: 'Finds businesses that need what you sell and writes to them.', needs: ['Gmail'],
    steps: ['Finds companies that match your best customers, like cafés and corporate gifting teams', 'Finds who decides and writes each one a personal email', 'You approve, it sends and handles the replies'] },
  { id: 'whatsapp', name: 'WhatsApp replies', icon: 'message', color: 'green' as Color, cat: 'Keep customers', by: 'FlashForward', cost: 'Pay per chat on Meta',
    line: 'Answers customer chats around the clock in your tone.', needs: ['WhatsApp Business'],
    steps: ['Reads incoming WhatsApp chats', 'Answers from your products, prices and policies', 'Hands you anything it shouldn’t answer alone'] },
  { id: 'ads', name: 'Ads', icon: 'chart', color: 'red' as Color, cat: 'Win customers', by: 'FlashForward', cost: 'Your ad budget',
    line: 'Turns your best posts into Meta and Google ads and watches every rupee.', needs: ['Meta Ads', 'Google Ads'],
    steps: ['Picks posts that already do well and makes ads from them', 'Proposes a daily budget and who to show them to', 'You approve, and it pauses anything that isn’t paying back'] },
  { id: 'photos', name: 'Product photos', icon: 'image', color: 'purple' as Color, cat: 'Get found', by: 'Community', cost: 'Uses image credits',
    line: 'Makes clean product shots and lifestyle scenes from a phone photo.', needs: ['Higgsfield'],
    steps: ['Takes a phone photo of a product', 'Makes a white-background shot and 3 table scenes in your style', 'You pick the ones you like, and it adds them to your store'] },
];
export const MARKET_CATS = ['All', 'Get found', 'Win customers', 'Keep customers', 'Win trust'];

export interface Why { label: string; detail: string; src: string }

// Your business: the sections Flash fills in.
export const PROFILE_SECTIONS = [
  { id: 'about', name: 'What you do', hint: 'Who you are, in a few lines' },
  { id: 'sell', name: 'What you sell', hint: 'Products, prices and offers' },
  { id: 'buyers', name: 'Who buys', hint: 'Your customers and what they worry about' },
  { id: 'voice', name: 'How you sound', hint: 'Flash writes like this everywhere' },
  { id: 'proof', name: 'Proof and stories', hint: 'What makes people trust you' },
  { id: 'must', name: 'Must include', hint: 'Include these facts when relevant in marketing' },
  { id: 'never', name: 'Never say', hint: 'Keep these facts and claims out of marketing' },
  { id: 'channels', name: 'Where to find you', hint: 'Socials, marketplaces and contact' },
  { id: 'competitors', name: 'Competitors', hint: 'Who buyers compare you with' },
];

// Everything FlashForward will connect to. group: account = your own account (free), paid = billed to your own plan.
export const CONNECTIONS = [
  { id: 'instagram_api', name: 'Instagram posting', group: 'account', what: 'Posts what you approve, through Instagram’s own API', uses: ['social'] },
  { id: 'imgbb', name: 'ImgBB', group: 'paid', what: 'Free image host: holds each slide for an hour while Instagram fetches it', uses: ['social'] },
  { id: 'instagram', name: 'Instagram in Chrome', group: 'account', what: 'Read competitors’ posts in your Chrome', uses: ['social'] },
  { id: 'linkedin', name: 'LinkedIn', group: 'account', what: 'Post for you (optional)', uses: ['social'] },
  { id: 'shopify', name: 'Shopify', group: 'account', what: 'Products, customers and page fixes', uses: ['seo', 'email'] },
  { id: 'website', name: 'Your website', group: 'account', what: 'Its code, in a folder here or on GitHub, so approved SEO changes go live', uses: ['seo'] },
  { id: 'gsc', name: 'Google Search Console', group: 'account', what: 'How you rank and get clicks on Google', uses: ['seo'] },
  { id: 'flashforward_site', name: 'FlashForward Creators', group: 'account', what: 'Your styles on flashforward.site: people order from your link, the orders come here', uses: ['creators'] },
  { id: 'gmail', name: 'Gmail', group: 'account', what: 'Send emails from your own address', uses: ['email'] },
  { id: 'dataforseo', name: 'DataForSEO', group: 'paid', what: 'Keyword volumes, Google results and AI answers (AI Mode, ChatGPT), per call', uses: ['seo'] },
  { id: 'treg', name: 'treg', group: 'paid', what: 'One key for many data providers, including DataForSEO’s keyword and AI-answer data', uses: ['seo'] },
  { id: 'ahrefs', name: 'Ahrefs', group: 'paid', what: 'Backlinks and deeper keyword research', uses: ['seo'] },
  { id: 'semrush', name: 'Semrush', group: 'paid', what: 'Keyword gaps and competitor traffic', uses: ['seo'] },
  { id: 'gemini', name: 'Google Gemini', group: 'paid', what: 'Pictures for your posts (Nano Banana), billed per image', uses: ['social'] },
  { id: 'openrouter', name: 'OpenRouter', group: 'paid', what: 'Pictures for your posts from many image models', uses: ['social'] },
  { id: 'higgsfield', name: 'Higgsfield', group: 'paid', what: 'Short videos and reels from your photos', uses: ['social'] },
  { id: 'elevenlabs', name: 'ElevenLabs', group: 'paid', what: 'Voiceovers for reels in your voice', uses: ['social'] },
  { id: 'canva', name: 'Canva', group: 'paid', what: 'Your brand templates for carousels and stories', uses: ['social'] },
  { id: 'runway', name: 'Runway', group: 'paid', what: 'Longer product videos and edits', uses: ['social'] },
  { id: 'klaviyo', name: 'Klaviyo', group: 'paid', what: 'Send emails at scale with better delivery', uses: ['email'] },
  { id: 'meta', name: 'Meta Ads', group: 'paid', what: 'Run Instagram and Facebook ads from your best posts', uses: ['social'] },
];

export const LEVELS = [
  { id: 'light', name: 'Light', desc: 'Up to 4 thinking runs a day: 3 posts a week, a monthly SEO check. Leaves most of your agent plan for you.' },
  { id: 'normal', name: 'Normal', desc: 'Up to 10 thinking runs a day: 1 post a day, a weekly SEO check.' },
  { id: 'busy', name: 'Busy', desc: 'Up to 25 thinking runs a day: 2 posts a day, SEO fixes every day. Uses more of your agent plan.' },
  { id: 'custom', name: 'Custom', desc: 'Your own number of thinking runs a day.' },
];

// Suggestions Flash offers, by the page you're on. They're sent to Flash as a message.
export const SUGGEST: Record<string, string[]> = {
  flash: ['What do you know about us?', 'What should we post this week?', 'What are you unsure about?'],
  home: ['What needs me today?', 'What should we do first?'],
  competitors: ['Who do buyers compare us with?', 'How should we stand out?'],
  ready: ['Why did you write this?', 'Make this shorter'],
  business: ['What are you unsure about?', 'What’s missing from our profile?'],
  social: ['What should we post this week?', 'Which posts would work for us?'],
  seo: ['What questions do our buyers ask AI?', 'Which page should we fix first?'],
  settings: ['Which level should I pick?'],
  connectors: ['Which connector should I add first?'],
  marketplace: ['What should we add next?'],
};

/** Tools whose two tabs are two sides of one page (Hire | Sell), drawn as a toggle instead of tabs. */
export const TOGGLE_TABS = ['creators'];

// Each tool's sub-tabs. Each tab is one stage of that tool's loop.
export const TABS: Record<string, [string, string][]> = {
  social: [['overview', 'Overview'], ['calendar', 'Calendar'], ['ideas', 'Ideas & Research'], ['plan', 'Plan'], ['styles', 'Styles'], ['results', 'Results'], ['setup', 'Setup']],
  creators: [['overview', 'Hire'], ['sell', 'Sell']],
  seo: [['overview', 'Overview'], ['analytics', 'Analytics'], ['plan', 'Game plan'], ['pages', 'Pages'], ['keywords', 'Keywords'], ['backlinks', 'Backlinks'], ['schedules', 'Schedules'], ['history', 'History'], ['setup', 'Setup']],
};
/** What each tab will show, while the tool is being built. */
export const TAB_EMPTY: Record<string, string> = {
  ideas: 'Post ideas Flash keeps from your business profile, your competitors and the season.',
  calendar: 'The week ahead: what’s planned, being written, waiting for you and posted.',
  published: 'Everything posted, with saves, shares and comments, so the next post learns from it.',
  ai: 'The questions your buyers ask ChatGPT, Gemini, Perplexity and Google, and who gets named.',
  google: 'Where you show up on Google, from Search Console.',
  health: 'What stops search engines and AI from reading your site, checked every week.',
  fixes: 'Page fixes Flash drafted, and the ones that are live.',
};

// ---------------------------------------------------------------- tasks you do together with Flash
// Approvals are finished work. These need something from you; clicking one opens a Flash chat for it.
export type TaskKind = 'answer' | 'do' | 'fix' | 'reply' | 'decide';
export const KINDS: Record<string, { label: string; icon: string; color: Color }> = {
  approve: { label: 'Approve', icon: 'check', color: 'green' },
  fix: { label: 'Fix', icon: 'alert', color: 'red' },
  reply: { label: 'Reply', icon: 'send', color: 'orange' },
  answer: { label: 'Answer', icon: 'message', color: 'blue' },
  do: { label: 'Do', icon: 'upload', color: 'purple' },
  decide: { label: 'Decide', icon: 'sliders', color: 'yellow' },
};
