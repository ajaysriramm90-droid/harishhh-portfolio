import { lazy, Suspense, useEffect, useState } from 'react';
import { FILM_LENGTH } from './film/scenes';
import { ui, useUI } from './film/store';
import type { Production } from './gl/Production';
import { CaseStudy } from './ui/CaseStudy';
import { caseFromHash, closeCase, openCase } from './ui/cases';
import { Cursor, Header, jump, Loader, Rail } from './ui/Chrome';
import { About, Contact, Experience, Hero, Projects, Proof, Skills } from './ui/Scenes';

const Stage = lazy(() => import('./gl/Stage'));

/**
 * One document, two ways to see it. The HTML is complete on its own (and that is what search engines, readers and
 * reduced-motion visitors get). When the browser can take it, the film mounts behind the same words.
 */
export function App() {
  const mode = useUI((s) => s.mode);
  const open = useUI((s) => s.open >= 0);
  const [film, setFilm] = useState<{ open: (p: Production) => void } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const still = () => {
      root.className = '';
      ui.set({ mode: 'still', phase: 'ready' });
      const k = caseFromHash();
      if (k >= 0) void openCase(k, null, false);
    };
    if (!root.classList.contains('film')) return still();
    let stop = () => {}, gone = false;
    import('./film/start')
      .then(({ startFilm }) => {
        if (gone) return;
        const f = startFilm();
        stop = f.stop;
        setFilm(f);
      })
      .catch((e) => {
        console.error(e);
        still();
      });
    return () => {
      gone = true;
      stop();
    };
  }, []);

  // the back button closes a case study, the forward button opens it again
  useEffect(() => {
    const pop = () => {
      const k = caseFromHash();
      if (k >= 0) void openCase(k, null, false);
      else if (ui.get().open >= 0) void closeCase(true);
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);

  const fail = () => {
    // the graphics could not start after all: show the still page rather than an empty one
    document.documentElement.className = '';
    ui.set({ mode: 'still', phase: 'ready' });
    setFilm(null);
  };

  return (
    <div onClick={jump}>
      <a className="skip" href="#projects">
        Skip to projects
      </a>
      {film && mode === 'film' && (
        <Suspense>
          <div className="canvas">
            <Stage onProgress={() => {}} onReady={film.open} onFail={fail} />
          </div>
        </Suspense>
      )}
      <Header />
      <main inert={open || undefined}>
        <Hero />
        <About />
        <Skills />
        <Experience />
        <Projects />
        <Proof />
        <Contact />
      </main>
      <Rail />
      <CaseStudy />
      <Loader />
      <Cursor />
      <div id="track" aria-hidden="true" style={{ '--film': FILM_LENGTH } as React.CSSProperties} />
    </div>
  );
}
