/**
 * Docusaurus client module: loads d3-transition for Mermaid.
 *
 * Mermaid imports `select` from `d3`, which marks itself as free of side effects, so webpack leaves out
 * d3-transition: the package that adds `transition()` to d3 selections. Mermaid's flowchart tooltips call it
 * whenever the pointer leaves a box, which then throws "tooltipElem.transition is not a function". Importing it here
 * adds `transition()` to the selections Mermaid uses (there is one copy of d3-selection).
 */
import 'd3-transition';
