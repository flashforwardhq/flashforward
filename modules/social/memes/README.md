# Meme clips

The clips the **Meme reaction** Reel style (and the GIF Reel in a new business's first posts) picks from. Every
install starts with `index.json`: links to 652 GIFs in
[swayam1998/animated-gifs-1](https://github.com/swayam1998/animated-gifs-1), made by its owner for public use. Two
ways to add your own; they stay on your computer (only this README and `index.json` are committed):

- **Files**: put clips here (`.mp4`, `.mov`, `.webm`, `.gif`).
- **Links**: `node scripts/meme-index.ts <owner/repo> <folder,folder,…>` writes `index.json`, a list of links to the
  clips in those folders of a public GitHub repo (names that are crude, sexual, about drugs or politicians are
  skipped). A linked clip is downloaded the first time a post uses it and kept in `cache/`. The folder a clip is in
  is its mood, so Flash picks by mood and name. The committed index was built with:
  `node scripts/meme-index.ts swayam1998/animated-gifs-1 excited-happy,shock,panic,mind-blown,dont-understand,thank-you,Approved,yes,no-nope,bored-tired-depressed,Thinking,i-want-it,lol,Surprise,deal-with-it,Coffee,stress`

- **Your own clips.** The linked GIFs are free to post. A clip you add yourself is yours to check: whether it may go
  on a business's account depends on its licence (many meme clips are "personal use only").
- **Names matter.** Flash picks a clip by its file name, so name it for what happens in it:
  `cat-screaming-holding-head.mp4`, `dog-shivering.mp4`.
- **Green, see-through or plain.** A clip on a green background is keyed (the green removed) automatically; a
  see-through one (WebM or ProRes with alpha) and a plain one (most GIFs) are used as they are.
- **Sound.** The clip's own sound is kept; a silent clip (a GIF) gets a track: one of yours from `data/music/`, else one from the linked CC0 library (`../music/`).
  A short clip plays again until it lasts about 4 seconds; clips longer than 12 seconds are cut at 12.
- **Flash's check** looks at a still of the clip it picked and swaps it if it isn't safe for a business's account.
