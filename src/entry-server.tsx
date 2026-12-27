import { renderToString } from 'react-dom/server';
import { App } from './App';
import { certifications, education, profile, projects, skills } from './data/profile';

export const render = () => renderToString(<App />);

/** Structured data for search engines. Only facts from the resume. */
export const head = () => {
  const person = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    description: profile.description,
    email: `mailto:${profile.email}`,
    sameAs: [profile.linkedin, profile.github],
    knowsAbout: skills.map((s) => s.name),
    affiliation: { '@type': 'CollegeOrUniversity', name: education[0].org },
    hasCredential: certifications.map((c) => ({ '@type': 'EducationalOccupationalCredential', name: c })),
    subjectOf: projects.map((p) => ({ '@type': 'CreativeWork', name: p.name, description: p.summary })),
  };
  return `<script type="application/ld+json">${JSON.stringify(person).replace(/</g, '\\u003c')}</script>`;
};
