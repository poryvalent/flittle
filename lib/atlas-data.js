import { PROJECTS } from "./projects.js";

const colours = [
  "#cfb777",
  "#f4eee4",
  "#c0cbd6",
  "#e9ddc6",
  "#ab8955",
  "#d3c8bc",
  "#afc5c0",
];
const spineNames = [
  "Lawit.ai",
  "Wealth CRM",
  "AcreSync",
  "Trumio",
  "BidFair",
  "Legal CRM",
  "Work Mgmt",
];
// Each project owns one shelf volume and keeps its real status and destination.
export const ATLAS_VOLUMES = PROJECTS.map((project, index) => {
  const name = spineNames[index] || project.title;
  const steps = project.tags.slice(0, 3);
  return {
    number: String(index + 1).padStart(2, "0"),
    name,
    title: project.title,
    chapter: project.kicker,
    sum: project.summary,
    steps,
    spine: colours[index % colours.length],
    project,
  };
});
