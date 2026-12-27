# Jothir Harishh S, portfolio

The whole site is one camera flight through a single machine. Scrolling moves the camera, and every scene turns into the next one. The machine is the resume: 30 cells for 30 skills, 9 blades for 9 certificates, 3 rings for 3 roles, 3 lenses for 3 projects, and one light in the middle.

React, TypeScript, Vite, Three.js with React Three Fiber and Drei, GSAP (ScrollTrigger, SplitText), Lenis, and custom GLSL. Every 3D object is modelled in code. There are no external models or textures to go missing.

## Run it

Needs Node 22 or newer.

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # type-checks, builds and pre-renders into dist/
npm run preview   # serves dist/ at http://localhost:4173
```

## Put it online

`dist/` is a plain static site and works from any host, at the root of a domain or in a subfolder.

- **Vercel:** import the repository. It detects Vite. Build command `npm run build`, output directory `dist`.
- **Netlify or Cloudflare Pages:** connect the repository with the same two settings.
- **Anywhere else:** run `npm run build` and upload the contents of `dist/`.

Once you know the address, set `SITE_URL` when building, for example `SITE_URL=https://example.com npm run build`. LinkedIn and WhatsApp only show the preview picture when it has a full address.

## Change the content

Everything factual is in [`src/data/profile.ts`](src/data/profile.ts): text, roles, projects, skills, certificates, education and links. The object is built from the same lists.

- **Add a skill:** add it to `skills`, then give it a place in [`src/gl/constellation/layout.ts`](src/gl/constellation/layout.ts), in both `wide` and `helix`.
- **Replace the resume:** overwrite `public/Jothir-Harishh-S-Resume.pdf`.
- **Add a project link or repository:** add a field to the project in `profile.ts` and show it in `src/ui/CaseStudy.tsx`.

## How it works

| Where | What it does |
| --- | --- |
| `src/film/film.ts` | The film: camera path and the state of every object for any scroll position. It keeps no state of its own, so scrolling back is exact. |
| `src/film/scenes.ts` | When each scene starts, rests and ends, measured in screens of scroll |
| `src/film/text.ts` | Every text animation, on the same clock as the camera |
| `src/film/engine.ts` | One tick for scroll, text and 3D, so they never drift apart |
| `src/gl/Production.ts` | Builds the world behind the loader and draws each frame |
| `src/gl/aperture/` | The signature object |
| `src/gl/worlds/` | The three project worlds, filmed onto the curved display |
| `src/gl/post/Pipeline.ts` | Bloom, depth of field, haze, light shafts, speed blur, grain, vignette |
| `src/ui/` | The HTML: scenes, navigation, case studies, cursor |

### Two versions of the same page

The HTML is complete on its own. Visitors with reduced motion switched on, no WebGL2 or no JavaScript get a still, fully readable page. Everyone else gets the film over the same words.

### Performance

The site picks one of three quality tiers for the device. If frames still drop, it lowers the resolution first, then switches off depth of field, then light shafts and reflections.

### Handy addresses

- `?q=high`, `?q=mid`, `?q=low` force a quality tier
- `?still=1` shows the still page
- `?motion=1` plays the film even with reduced motion switched on
- `#projects`, `#nutri-scan` and the other names link straight to a scene or a case study

### The 3D letters

The name is cut from a variable font at two weights, so each letter can change weight on its own. To change the letters or the font, edit and run `tools/build-type.py` (the requirements are listed at the top of the file).

## Licences

[Science Gothic](https://github.com/googlefonts/science-gothic) and [Martian Mono](https://github.com/evilmartians/mono) are used under the SIL Open Font License. The licence texts are in `src/assets/fonts`.
