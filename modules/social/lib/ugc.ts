// UGC hook clips for the ugc-clip styles: files in modules/social/ugc/, and clips listed by link in
// ugc/index.json (hosted on Cloudflare R2). Downloaded on first use and cached locally in ugc/cache/.
import { clipLibrary } from './clips.ts';

const ugc = clipLibrary('ugc', 'UGC clip');

export const UGC_DIR = ugc.dir;
/** Every UGC clip Flash may pick: local files in the folder, then the indexed R2 clips. */
export const ugcFiles = ugc.files;
/** The clip on disk, downloading a linked one on first use. '' when it isn't in the library. */
export const ugcPath = ugc.path;
/** The list Flash reads when writing a UGC Reel: clips grouped by expression/setting, with descriptions. */
export const ugcList = ugc.list;
/** Full catalog of UGC clips with preview URLs and descriptions, for the dashboard picker. */
export const ugcCatalog = ugc.catalog;
/** A clip at random for a post (skipping recent ones), and what a clip shows. */
export const ugcPick = ugc.pick;
export const ugcDescribe = ugc.describe;
