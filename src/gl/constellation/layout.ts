import { Vector3 } from 'three';
import { skills, type ProjectId } from '../../data/profile';

/**
 * Where things float, relative to the centre of the constellation.
 *
 * Landscape: the map means something. The three projects form a triangle, each skill sits near the projects
 * that used it, and Python lands in the middle because all three did. Skills without a project orbit outside.
 *
 * Portrait: a tall helix you can spin with a thumb, with the projects stacked along its axis.
 */
type P3 = [number, number, number];

const wide: Record<string, P3> = {
  Python: [0.1, 1.15, 2.4],
  React: [-1.1, 4.25, 0.2], FastAPI: [1.7, 3.05, -1.6],
  GIS: [-8.3, 4.35, -1], 'Machine Learning': [-5.0, -0.75, 1.6],
  LLM: [7.7, 4.5, -1.2], NLP: [8.6, 2.5, 1], RAG: [6.9, 0.45, 1.7],
  TensorFlow: [-3.4, -2.75, 2.1], OpenCV: [-2.9, -5.15, -1], YOLO: [2.7, -5.6, 0.2], Flutter: [3.9, -2.75, 2.1],
  'scikit-learn': [-7.6, -2.55, -1], pandas: [-9.6, -0.9, -2.2],
  Java: [-11.4, 2.3, -0.6], 'Spring Boot': [-11.9, 4.9, -2], MySQL: [-11.7, -2.6, 0.6], 'Power BI': [-8.4, -4.45, 0.7],
  JavaScript: [3.9, 5.85, -2], 'Node.js': [7.7, -1.6, -0.4], 'Express.js': [9.7, 0.55, -1.6], MongoDB: [9.2, -3.2, 0.6], Firebase: [6.3, -4.2, -1],
  Docker: [-5.0, 6.0, -2], Git: [8.3, 6.2, -2.2], GitHub: [10.4, 5.3, -1.6], 'REST APIs': [5.0, -6.15, -1.6], Postman: [8.5, -5.8, -1],
  Figma: [-12.3, 0.5, -2.4], 'VS Code': [-6.4, 1.05, -2.6],
};

const wideProjects: Record<ProjectId, P3> = {
  'solar-wind': [-5.0, 3.1, 0.6],
  'hire-sense': [5.1, 2.75, -0.4],
  'nutri-scan': [0.35, -3.35, 1.1],
};
const tallProjects: Record<ProjectId, P3> = {
  'solar-wind': [0, 5.9, 0],
  'hire-sense': [0, 1.2, 0],
  'nutri-scan': [0, -3.6, 0],
};

/** Order along the helix keeps each skill level with the projects it belongs to. */
const helix = [
  'Spring Boot', 'Docker', 'GIS', 'Java', 'Machine Learning', 'MySQL', 'React', 'pandas', 'FastAPI', 'JavaScript', 'Python',
  'Git', 'LLM', 'Node.js', 'NLP', 'GitHub', 'RAG', 'Express.js', 'Figma', 'TensorFlow', 'MongoDB', 'OpenCV', 'VS Code',
  'YOLO', 'Firebase', 'Flutter', 'REST APIs', 'scikit-learn', 'Postman', 'Power BI',
];

export const HELIX_RADIUS = 5.1;

export interface Node {
  name: string;
  wide: Vector3;
  /** angle and height on the helix */
  angle: number;
  y: number;
}

export const nodes: Node[] = skills.map((s) => {
  const i = helix.indexOf(s.name);
  const w = wide[s.name];
  if (!w || i < 0) throw new Error(`No place in the constellation for "${s.name}"`);
  return { name: s.name, wide: new Vector3(...w), angle: i * 2.39996 + 0.4, y: 8.9 - i * 0.52 };
});

export const projectAt = (id: ProjectId, tall: boolean) => new Vector3(...(tall ? tallProjects : wideProjects)[id]);

/** Skills that belong together without sharing a project. */
const kin: [string, string][] = [
  ['MongoDB', 'Express.js'], ['Express.js', 'Node.js'], ['Node.js', 'JavaScript'], ['JavaScript', 'React'],
  ['Java', 'Spring Boot'], ['Java', 'MySQL'], ['pandas', 'scikit-learn'], ['scikit-learn', 'TensorFlow'], ['pandas', 'Python'],
  ['Git', 'GitHub'], ['REST APIs', 'Postman'], ['REST APIs', 'Firebase'], ['Power BI', 'MySQL'],
];

export interface Link {
  /** Index of the skill. */
  a: number;
  /** Index of a second skill, or of a project when `project` is set. */
  b: number;
  project: boolean;
}

export function links(ids: ProjectId[]): Link[] {
  const at = (n: string) => skills.findIndex((s) => s.name === n);
  return [
    ...skills.flatMap((s, a) => (s.projects ?? []).map((p) => ({ a, b: ids.indexOf(p), project: true }))),
    ...kin.map(([x, y]) => ({ a: at(x), b: at(y), project: false })),
  ];
}
