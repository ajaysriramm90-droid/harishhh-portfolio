import { type CSSProperties, type PointerEvent as PE, useEffect, useRef } from 'react';
import {
  about, certifications, contact, education, hero, parts, profile, projects, proof, roles, skills,
} from '../data/profile';
import { FIGURE, GATE, SHOW } from '../film/scenes';
import { anchor, rig } from '../film/rig';
import { ui, useUI } from '../film/store';
import { live } from './Chrome';
import { openCase } from './cases';
import { Arrow } from './icons';
import { Magnetic } from './Magnetic';

/** A headline whose lines are real line breaks in the design, not in the text. */
const Title = ({ lines, id, as: As = 'h2', className = '' }: { lines: string[]; id?: string; as?: 'h2' | 'h3'; className?: string }) => (
  <As id={id} className={`title kinetic ${className}`} aria-label={lines.join(' ')}>
    {lines.map((l) => (
      <span key={l} className="row" aria-hidden="true">
        {l}{' '}
      </span>
    ))}
  </As>
);

export function Hero() {
  return (
    <section id="top" className="scene hero" data-scene="top">
      <h1 className="name">
        <span>{profile.first}</span> <span>{profile.last}</span> <span className="initial">S</span>
      </h1>
      <div className="hero-text">
        <p className="lead">
          {hero.lines.map((l) => (
            <span key={l} className="row">
              {l}{' '}
            </span>
          ))}
        </p>
      </div>
      <a className="cue" href="#about" data-cursor="Fly in">
        <span className="cue-in">
          <span className="cue-line" aria-hidden="true" />
          Scroll to fly in
        </span>
      </a>
    </section>
  );
}

export function About() {
  return (
    <section id="about" className="scene about" data-scene="about" aria-labelledby="about-title">
      <div className="about-text">
        <Title id="about-title" lines={about.title} />
        <div className="story">
          {about.lines.map((l) => (
            <p key={l} className="lead">
              {l}
            </p>
          ))}
        </div>
      </div>
      <p className="about-object mono">{about.object}</p>
      <ul className="parts" aria-label="What each part of the object stands for">
        {parts.map((p) => (
          <li key={p.id} className={`part part-${p.id}`} ref={anchor(`part:${p.id}`)}>
            <span className="part-tag">
              <b>{p.count}</b> {p.name}
              <i>{p.meaning}</i>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const usedIn = (i: number) => {
  const s = skills[i];
  return {
    projects: (s.projects ?? []).map((id) => projects.find((p) => p.id === id)!.short),
    roles: (s.roles ?? []).map((id) => roles.find((r) => r.id === id)!),
    certs: s.certs ?? [],
  };
};

export function Skills() {
  const skill = useUI((s) => s.skill);
  const project = useUI((s) => s.project);
  const area = useRef<HTMLDivElement>(null);
  const at = skill >= 0 ? usedIn(skill) : null;

  // spin the helix with a thumb; vertical swipes keep scrolling the film
  const spin = useRef({ x: 0, on: false, v: 0 });
  const down = (e: PE) => {
    if (e.pointerType !== 'mouse') spin.current = { x: e.clientX, on: true, v: 0 };
  };
  const move = (e: PE) => {
    const s = spin.current;
    if (!s.on) return;
    s.v = (e.clientX - s.x) * 0.0075;
    rig.drag += s.v;
    s.x = e.clientX;
  };
  const up = () => (spin.current.on = false);
  useEffect(() => {
    let raf = 0;
    const glide = () => {
      const s = spin.current;
      if (!s.on && Math.abs(s.v) > 0.0004) rig.drag += s.v *= 0.95;
      raf = requestAnimationFrame(glide);
    };
    if (matchMedia('(pointer: coarse)').matches && document.documentElement.classList.contains('film')) raf = requestAnimationFrame(glide);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Until someone reaches for it, the constellation explains itself: scrolling lights up a few skills in turn.
  const tour = useRef({ taken: false, at: -1 });
  const readout = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      live.each(() => {
        const t = tour.current, T = rig.T;
        if (T < 8 || T > 11) t.taken = false;
        if (t.taken) return;
        const name = T < 9.35 || T > 10.22 ? '' : T < 9.66 ? 'Python' : T < 9.94 ? 'React' : 'TensorFlow';
        const want = name ? skills.findIndex((s) => s.name === name) : -1;
        if (want !== t.at) ui.set({ skill: (t.at = want), project: -1 });
      }),
    [],
  );
  const take = () => {
    tour.current = { taken: true, at: -1 };
    readout.current?.setAttribute('aria-live', 'polite');
  };

  const pick = (i: number) => {
    take();
    ui.set({ skill: i, project: -1 });
  };
  const pickProject = (k: number) => {
    take();
    ui.set({ project: k, skill: -1 });
  };
  return (
    <section id="skills" className="scene skills" data-scene="skills" aria-labelledby="skills-title">
      <div className="skills-head">
        <Title id="skills-title" lines={[`${skills.length} skills,`, 'one system.']} />
        <p className="hint mono">
          <span className="fine">Point at a skill to see where it was used.</span>
          <span className="coarse">Tap a skill to see where it was used. Swipe sideways to turn.</span>
        </p>
      </div>
      <div className="readout" ref={readout} data-on={skill >= 0 || project >= 0 ? '' : undefined}>
        {skill >= 0 && at && (
          <div key={skill}>
            <p className="readout-name">{skills[skill].name}</p>
            <dl>
              {at.projects.length > 0 && (
                <div>
                  <dt>Projects</dt>
                  <dd>{at.projects.join(', ')}</dd>
                </div>
              )}
              {at.roles.length > 0 && (
                <div>
                  <dt>Roles</dt>
                  <dd>{at.roles.map((r) => `${r.title}, ${r.org}`).join('; ')}</dd>
                </div>
              )}
              {at.certs.length > 0 && (
                <div>
                  <dt>Certified</dt>
                  <dd>{at.certs.join(', ')}</dd>
                </div>
              )}
              {!at.projects.length && !at.roles.length && !at.certs.length && (
                <div>
                  <dt>Toolkit</dt>
                  <dd>{skills[skill].group}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
        {project >= 0 && (
          <div key={`p${project}`}>
            <p className="readout-name">{projects[project].short}</p>
            <dl>
              <div>
                <dt>Built with</dt>
                <dd>{projects[project].stack.join(', ')}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>
      <div className="sky" ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}>
        <ul className="stars" aria-label="Skills">
          {skills.map((s, i) => (
            <li key={s.name} ref={anchor(`skill:${i}`)} className={skill === i ? 'star on' : 'star'}>
              <button
                type="button"
                data-cursor=""
                onPointerEnter={(e) => e.pointerType === 'mouse' && pick(i)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && ui.set({ skill: -1 })}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && pick(i)}
                onBlur={() => ui.set({ skill: -1 })}
                onClick={() => pick(i)}
              >
                {s.name}
              </button>
              <span className="used">
                {[...usedIn(i).projects, ...usedIn(i).roles.map((r) => r.org), ...usedIn(i).certs.map((c) => `${c} certificate`)].join(', ')}
              </span>
            </li>
          ))}
        </ul>
        <ul className="planets" aria-label="Projects in the constellation">
          {projects.map((p, k) => (
            <li key={p.id} ref={anchor(`project:${k}`)} className={project === k ? 'planet on' : 'planet'}>
              <button
                type="button"
                data-cursor=""
                onPointerEnter={(e) => e.pointerType === 'mouse' && pickProject(k)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && ui.set({ project: -1 })}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && pickProject(k)}
                onBlur={() => ui.set({ project: -1 })}
                onClick={() => pickProject(k)}
              >
                {p.short}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Experience() {
  return (
    <section id="experience" className="scene experience" data-scene="experience" aria-labelledby="experience-title">
      <h2 id="experience-title" className="vh">
        Experience
      </h2>
      <ol className="gates">
        {roles.map((r, k) => (
          <li key={r.id} className="gate" data-gate={k} data-at={GATE[k].hold}>
            <div className="gate-in">
              <p className="gate-when mono">
                <time dateTime={r.from}>{r.when}</time>
              </p>
              <h3 className="gate-title kinetic">{r.title}</h3>
              <p className="gate-org">{r.org}</p>
              <p className="gate-figure">
                <b>{r.figure}</b> <span>{r.figureLabel}</span>
              </p>
              <p className="gate-text">{r.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const display: Record<string, string[]> = {
  'solar-wind': ['Solar & Wind', 'Deployment', 'Intelligence'],
  'nutri-scan': ['Nutri', 'Scan'],
  'hire-sense': ['Hire', 'Sense'],
};

export function Projects() {
  return (
    <section id="projects" className="scene projects" data-scene="projects" aria-labelledby="projects-title">
      <h2 id="projects-title" className="vh">
        Projects
      </h2>
      <ol className="shows">
        {projects.map((p, k) => (
          <li
            key={p.id}
            className={`show show-${p.id}`}
            data-show={k}
            data-at={SHOW[k].hold}
            data-cursor="Open"
            // in the film the whole picture is the way in; the button is there for everyone else
            onClick={(e) => ui.get().mode === 'film' && !(e.target as Element).closest('button') && openCase(k, e.currentTarget.querySelector<HTMLElement>('.open'))}
          >
            <img className="still-only" src={`./stills/${p.id}.webp`} alt="" loading="lazy" width={1600} height={900} />
            <div className="show-text">
              <Title as="h3" lines={display[p.id]} className={p.id === 'solar-wind' ? 'long' : ''} />
              <p className="lead">{p.line}</p>
              <p className="show-summary">{p.summary}</p>
              <p className="stack mono">{p.stack.join(' \u00b7 ')}</p>
              <Magnetic>
                <button type="button" className="open" data-cursor="Open" onClick={(e) => openCase(k, e.currentTarget)}>
                  <span>Open case study</span>
                  <Arrow />
                </button>
              </Magnetic>
            </div>
            {p.figures.length > 0 && (
              <ul className="show-figures">
                {p.figures.map((f) => (
                  <li key={f.label}>
                    <b>{f.value}</b>
                    <span>{f.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Proof() {
  return (
    <section id="proof" className="scene proof" data-scene="proof" aria-labelledby="proof-title">
      <h2 id="proof-title" className="vh">
        Achievements and education
      </h2>
      <ol className="figures">
        {proof.map((f, k) => (
          <li key={f.title} className="figure" data-figure={k} data-at={FIGURE[k].hold}>
            <p className="figure-value">{f.glyphs}</p>
            <h3 className="figure-title kinetic">{f.title}</h3>
            {f.text && <p className="lead">{f.text}</p>}
            {f.title === 'CGPA' && (
              <ul className="schools">
                {education.map((e) => (
                  <li key={e.title}>
                    <b>{e.title}</b>
                    <span>{e.org}</span>
                    <span className="mono when">{e.when}</span>
                    <span className="mono score">{e.scoreLabel === 'CGPA' ? `CGPA ${e.score}` : e.score}</span>
                  </li>
                ))}
              </ul>
            )}
            {f.title === 'Certifications' && (
              <ul className="certs">
                {certifications.map((c, i) => (
                  <li key={c} style={{ '--i': i } as CSSProperties}>
                    {c}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Contact() {
  return (
    <section id="contact" className="scene contact" data-scene="contact" aria-labelledby="contact-title">
      <div className="contact-text">
        <Title id="contact-title" lines={contact.title} />
        <p className="lead">{contact.text}</p>
        <Magnetic className="cta-wrap" reach={80} strength={0.38}>
          <a className="cta" href={`mailto:${profile.email}`} data-cursor="Write">
            <span className="cta-label">{contact.cta}</span>
            <Arrow />
          </a>
        </Magnetic>
        <p className="address">
          <a href={`mailto:${profile.email}`}>{profile.email}</a>
        </p>
        <ul className="links">
          <li>
            <Magnetic reach={16}>
              <a href={profile.linkedin} target="_blank" rel="noreferrer">
                LinkedIn
              </a>
            </Magnetic>
          </li>
          <li>
            <Magnetic reach={16}>
              <a href={profile.github} target="_blank" rel="noreferrer">
                GitHub
              </a>
            </Magnetic>
          </li>
          <li>
            <Magnetic reach={16}>
              <a href={`./${profile.resume}`} download data-cursor="PDF">
                Download resume
              </a>
            </Magnetic>
          </li>
        </ul>
      </div>
    </section>
  );
}
