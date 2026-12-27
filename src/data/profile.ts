/**
 * Every fact on the site lives in this file, and every fact here comes from the resume.
 * The signature object is built from it: change a list and the number of parts changes with it.
 */

export type ProjectId = 'solar-wind' | 'nutri-scan' | 'hire-sense';
export type RoleId = 'java' | 'ml' | 'data';

export interface Project {
  id: ProjectId;
  name: string;
  /** Short form for tight labels. */
  short: string;
  line: string;
  summary: string;
  stack: string[];
  figures: { value: string; label: string }[];
  /** What the system does, step by step, in the resume's own terms. */
  steps: { title: string; text: string }[];
  brief: string;
  closing: string;
}

export interface Role {
  id: RoleId;
  title: string;
  org: string;
  when: string;
  from: string;
  to: string;
  figure: string;
  figureLabel: string;
  text: string;
}

export interface Skill {
  name: string;
  group: 'Languages' | 'Frameworks' | 'Databases' | 'Tools' | 'AI and data';
  projects?: ProjectId[];
  roles?: RoleId[];
  certs?: string[];
}

export const profile = {
  name: 'Jothir Harishh S',
  first: 'Jothir',
  last: 'Harishh',
  email: 'jothirharishh@gmail.com',
  linkedin: 'https://www.linkedin.com/in/s-jothir-harishh-213a23298/',
  github: 'https://github.com/jothirharish',
  resume: 'Jothir-Harishh-S-Resume.pdf',
  title: 'Jothir Harishh S, full-stack and machine learning',
  description:
    'Computer Science Engineering student who builds the model and the product around it. MERN stack, Python, TensorFlow and scikit-learn. Three projects in renewable energy, food recognition and adaptive interviews.',
};

export const hero = {
  lines: ['Computer science engineering student.', 'I build the model, and the product around it.'],
};

export const about = {
  title: ['I build', 'the whole', 'path.'],
  lines: [
    'Data goes in, a decision comes out. I work on everything in between.',
    'On the web side, that is the MERN stack, end to end.',
    'On the model side, it is Python, TensorFlow and scikit-learn.',
    'Between May and September 2025 I took on three roles: Java, machine learning, data science.',
    'Outside the coursework: competitive coding, leading teams, and whatever technology does next.',
  ],
  object: 'This machine is my resume. Every part of it is counted from the page.',
};

export const roles: Role[] = [
  {
    id: 'java',
    title: 'Java Trainee',
    org: '1Stop, IIT Guwahati',
    when: 'May to June 2025',
    from: '2025-05',
    to: '2025-06',
    figure: '3',
    figureLabel: 'enterprise applications',
    text: 'Built in Java Swing and MySQL on an MVC architecture, with pooled database connections.',
  },
  {
    id: 'ml',
    title: 'Machine Learning Intern',
    org: 'WINWAYS',
    when: 'June to July 2025',
    from: '2025-06',
    to: '2025-07',
    figure: '95%',
    figureLabel: 'accuracy',
    text: 'Designed and deployed three models with scikit-learn and TensorFlow.',
  },
  {
    id: 'data',
    title: 'Data Science Intern',
    org: 'Zidio Development',
    when: 'August to September 2025',
    from: '2025-08',
    to: '2025-09',
    figure: '15',
    figureLabel: 'KPI visualizations',
    text: 'Engineered time-series forecasting models and developed the Power BI dashboards.',
  },
];

export const projects: Project[] = [
  {
    id: 'solar-wind',
    name: 'Solar & Wind Deployment Intelligence',
    short: 'Solar & Wind',
    line: 'Where should the next turbine stand?',
    summary: 'Scores renewable sites, forecasts their energy, runs the financials and recommends where to build.',
    stack: ['Python', 'FastAPI', 'React', 'GIS', 'Machine Learning'],
    figures: [],
    brief:
      'Choosing land for solar and wind means weighing terrain, energy and money at the same time. This platform puts all three in one place and ends with a recommendation.',
    steps: [
      { title: 'Score the site', text: 'Every candidate location gets a suitability score for renewable deployment.' },
      { title: 'Forecast the energy', text: 'Models estimate what the site would generate.' },
      { title: 'Run the financials', text: 'The forecast feeds a financial analysis of the deployment.' },
      { title: 'Recommend', text: 'The platform turns the results into automated site recommendations.' },
    ],
    closing: 'Four questions about one piece of land, answered in one place.',
  },
  {
    id: 'nutri-scan',
    name: 'Nutri Scan',
    short: 'Nutri Scan',
    line: 'It knows what is on the plate.',
    summary: 'Recognises food on camera, then uses wearable data to make the diet advice personal.',
    stack: ['Python', 'TensorFlow', 'OpenCV', 'YOLO', 'Flutter'],
    figures: [
      { value: '1,000+', label: 'meals analysed every month' },
      { value: '25%', label: 'increase in diet adherence' },
    ],
    brief:
      'A camera recognises the food. A wearable adds the person. Together they turn a meal into diet advice made for one body, not an average one.',
    steps: [
      { title: 'See the meal', text: 'YOLO, OpenCV and TensorFlow recognise the food in front of the camera.' },
      { title: 'Read the body', text: 'Wearable integration adds the person to the picture, not just the plate.' },
      { title: 'Advise', text: 'Both feed personalised diet recommendations in a Flutter app.' },
    ],
    closing: 'More than 1,000 meals analysed a month, and diet adherence up by 25%.',
  },
  {
    id: 'hire-sense',
    name: 'Hire Sense',
    short: 'Hire Sense',
    line: 'An interview that adapts to you.',
    summary: 'Writes technical questions, evaluates the answers, finds the skill gaps and adjusts the difficulty.',
    stack: ['Python', 'FastAPI', 'React', 'LLM', 'NLP', 'RAG'],
    figures: [{ value: '10+', label: 'technical domains covered' }],
    brief:
      'Everyone gets a different interview, because the next question depends on the last answer. Hire Sense reads how someone responds and moves the difficulty to meet them.',
    steps: [
      { title: 'Ask', text: 'An LLM with retrieval generates technical questions across more than ten domains.' },
      { title: 'Evaluate', text: 'NLP evaluates the answers.' },
      { title: 'Find the gap', text: 'The evaluation shows where the skill gaps are.' },
      { title: 'Adapt', text: 'Difficulty moves up or down to match what the person knows.' },
    ],
    closing: 'Question, answer, gap, adjust. Then the next question.',
  },
];

export const certifications = [
  'Generative AI',
  'MongoDB',
  'MERN',
  'Python for Data Analysis',
  'React',
  'Node.js',
  'Docker',
  'Cloud Computing',
  'Java Programming',
];

/** The skills section of the resume, plus the technologies named in its project stacks. */
export const skills: Skill[] = [
  { name: 'Python', group: 'Languages', projects: ['solar-wind', 'nutri-scan', 'hire-sense'], certs: ['Python for Data Analysis'] },
  { name: 'Java', group: 'Languages', roles: ['java'], certs: ['Java Programming'] },
  { name: 'JavaScript', group: 'Languages' },
  { name: 'Node.js', group: 'Languages', certs: ['Node.js', 'MERN'] },
  { name: 'Express.js', group: 'Languages', certs: ['MERN'] },
  { name: 'React', group: 'Frameworks', projects: ['solar-wind', 'hire-sense'], certs: ['React', 'MERN'] },
  { name: 'FastAPI', group: 'Frameworks', projects: ['solar-wind', 'hire-sense'] },
  { name: 'Spring Boot', group: 'Frameworks' },
  { name: 'Flutter', group: 'Frameworks', projects: ['nutri-scan'] },
  { name: 'TensorFlow', group: 'AI and data', projects: ['nutri-scan'], roles: ['ml'] },
  { name: 'scikit-learn', group: 'AI and data', roles: ['ml'] },
  { name: 'pandas', group: 'AI and data' },
  { name: 'OpenCV', group: 'AI and data', projects: ['nutri-scan'] },
  { name: 'YOLO', group: 'AI and data', projects: ['nutri-scan'] },
  { name: 'Machine Learning', group: 'AI and data', projects: ['solar-wind'], roles: ['ml'] },
  { name: 'GIS', group: 'AI and data', projects: ['solar-wind'] },
  { name: 'LLM', group: 'AI and data', projects: ['hire-sense'] },
  { name: 'NLP', group: 'AI and data', projects: ['hire-sense'] },
  { name: 'RAG', group: 'AI and data', projects: ['hire-sense'] },
  { name: 'MySQL', group: 'Databases', roles: ['java'] },
  { name: 'MongoDB', group: 'Databases', certs: ['MongoDB', 'MERN'] },
  { name: 'Firebase', group: 'Databases' },
  { name: 'Power BI', group: 'Tools', roles: ['data'] },
  { name: 'Docker', group: 'Tools', certs: ['Docker'] },
  { name: 'Git', group: 'Tools' },
  { name: 'GitHub', group: 'Tools' },
  { name: 'REST APIs', group: 'Tools' },
  { name: 'Postman', group: 'Tools' },
  { name: 'Figma', group: 'Tools' },
  { name: 'VS Code', group: 'Tools' },
];

export const education = [
  {
    title: 'B.E. Computer Science and Engineering',
    org: 'PSNA College of Engineering and Technology',
    when: '2023 to 2027',
    score: '8.2',
    scoreLabel: 'CGPA',
  },
  { title: 'HSE, 12th', org: 'NSW Matric Hr. Sec. School', when: '2022 to 2023', score: '82%', scoreLabel: 'score' },
  { title: 'SSLC, 10th', org: 'Velammal Bodhi Campus', when: '2020 to 2021', score: '79%', scoreLabel: 'score' },
];

/** Each one is written out by the particle swarm. `glyphs` is what the particles form. */
export const proof = [
  { glyphs: '95%', title: 'Model accuracy', text: 'Three models designed and deployed as a machine learning intern at WINWAYS.' },
  { glyphs: '1,000+', title: 'Meals a month', text: 'Analysed by Nutri Scan, the food recognition system.' },
  { glyphs: '25%', title: 'Better adherence', text: 'Increase in diet adherence with Nutri Scan and its personalised advice.' },
  { glyphs: '8.2', title: 'CGPA', text: '' },
  { glyphs: '9', title: 'Certifications', text: '' },
];

/** What each part of the object stands for. */
export const parts = [
  { id: 'cells', count: skills.length, name: 'cells', meaning: 'skills' },
  { id: 'blades', count: certifications.length, name: 'blades', meaning: 'certifications' },
  { id: 'rings', count: roles.length, name: 'rings', meaning: 'roles' },
  { id: 'lenses', count: projects.length, name: 'lenses', meaning: 'projects' },
];

export const contact = {
  title: ['Give me', 'a hard', 'problem.'],
  text: 'I am looking for an internship in full-stack development, data science or machine learning.',
  cta: 'Email me',
};
