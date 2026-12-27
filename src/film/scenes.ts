/** Time in the film is measured in screens: 1 is one viewport height of scrolling. */
export type SceneId = 'top' | 'about' | 'skills' | 'experience' | 'projects' | 'proof' | 'contact';

export interface SceneMark {
  id: SceneId;
  label: string;
  /** When the scene's text is on stage. */
  from: number;
  to: number;
  /** Where links to this scene land: the moment it is composed and readable. */
  rest: number;
}

/** Moments inside scenes that the text and the 3D both need. */
const mark = (at: number, hold: number, out: number) => ({ in: at, hold: at + hold, out: at + out });
export const GATE = [12.1, 13.9, 15.7].map((at) => ({ ...mark(at, 0.55, 0.95), pass: at + 1.22 }));
export const SHOW = [18.1, 20.2, 22.3].map((at) => mark(at, 0.95, 1.5));
/** The last two figures carry lists, so they stay longer. */
export const FIGURE = [mark(25, 0.5, 0.74), mark(26, 0.5, 0.74), mark(27, 0.5, 0.74), mark(28, 0.65, 1.02), mark(29.3, 0.65, 1.05)];
/** When the last figure lets go and everything starts to come back together. */
export const END = FIGURE[4].out;
export const FILM_LENGTH = END + 2.4;

export const SCENES: SceneMark[] = [
  { id: 'top', label: 'Name', from: 0, to: 1.0, rest: 0 },
  { id: 'about', label: 'About', from: 3.3, to: 7.3, rest: 5.0 },
  { id: 'skills', label: 'Skills', from: 7.9, to: 10.7, rest: 9.2 },
  { id: 'experience', label: 'Experience', from: 11.6, to: 17.1, rest: GATE[0].hold },
  { id: 'projects', label: 'Projects', from: 17.8, to: 24.4, rest: SHOW[0].hold },
  { id: 'proof', label: 'Proof', from: 25.0, to: END + 0.2, rest: FIGURE[0].hold },
  { id: 'contact', label: 'Contact', from: END + 0.9, to: FILM_LENGTH, rest: FILM_LENGTH },
];
