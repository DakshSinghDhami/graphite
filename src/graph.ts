/**
 * D3 force-directed graph for the knowledge graph visualisation.
 *
 * Nodes = notes, edges = @mention links between notes.
 * Features: drag, zoom/pan, node sizing by degree, colour coding by tag.
 */

import * as d3 from 'd3';
import { type Note, getAllNotes } from './notes';

// ---------------------------------------------------------------------------
export interface GraphNode {
  id: string;
  title: string;
  tags: string[];
  degree: number;
  // D3 position (set by simulation)
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
}

// ---------------------------------------------------------------------------
const CONTAINER_ID = 'graph-container';
const SVG_ID = 'graph-svg';

const NODE_MIN_R = 6;
const NODE_MAX_R = 28;

// Tag → colour mapping (cyclic)
const TAG_COLORS = [
  '#a855f7', // purple
  '#ff6b35', // orange
  '#06b6d4', // cyan
  '#f59e0b', // amber
  '#10b981', // emerald
  '#ef4444', // red
  '#8b5cf6', // violet
  '#ec4899', // pink
];

// ---------------------------------------------------------------------------
type ClickCallback = (nodeId: string) => void;

export function initGraph(
  onNodeClick: ClickCallback,
): { refresh: () => void; highlightNode: (id: string | null) => void } {
  const container = document.getElementById(CONTAINER_ID);
  if (!container) throw new Error(`#${CONTAINER_ID} not found`);

  const svg = d3.select<SVGSVGElement, unknown>(`#${SVG_ID}`);
  const width = container.clientWidth;
  const height = container.clientHeight;

  svg.attr('viewBox', [0, 0, width, height]);

  // Zoom behaviour
  const g = svg.append('g'); // container for graph elements

  const zoomBehaviour = d3.zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.15, 4])
    .on('zoom', (event) => {
      g.attr('transform', event.transform);
    });

  svg.call(zoomBehaviour);

  // Simulation
  const simulation = d3.forceSimulation<GraphNode>()
    .force(
      'link',
      d3.forceLink<GraphNode, GraphLink>().id((d) => d.id).distance(120),
    )
    .force('charge', d3.forceManyBody().strength(-250))
    .force('center', d3.forceCenter(width / 2, height / 2))
    .force('collision', d3.forceCollide().radius(30));

  // -----------------------------------------------------------------------
  // Build data from notes
  // -----------------------------------------------------------------------
  function buildGraphData(): { nodes: GraphNode[]; links: GraphLink[] } {
    const notes = getAllNotes();
    const nodeMap = new Map<string, GraphNode>();

    for (const note of notes) {
      nodeMap.set(note.id, {
        id: note.id,
        title: note.title,
        tags: note.tags,
        degree: 0,
      });
    }

    const links: GraphLink[] = [];
    for (const note of notes) {
      for (const linkId of note.links) {
        if (nodeMap.has(linkId)) {
          links.push({ source: note.id, target: linkId });
          // Increment degree for both ends
          const src = nodeMap.get(note.id);
          const tgt = nodeMap.get(linkId);
          if (src) src.degree++;
          if (tgt) tgt.degree++;
        }
      }
    }

    return { nodes: Array.from(nodeMap.values()), links };
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  function refresh(): void {
    const { nodes, links } = buildGraphData();
    const maxDeg = Math.max(1, ...nodes.map((n) => n.degree));

    // --- Links ---
    const link = g
      .selectAll<SVGLineElement, GraphLink>('.link')
      .data(links, (d: any) => `${d.source}-${d.target}`);

    link.exit().remove();

    const linkEnter = link
      .enter()
      .append('line')
      .attr('class', 'link')
      .attr('stroke', 'rgba(168, 85, 247, 0.12)')
      .attr('stroke-width', 1.5);

    // --- Nodes ---
    const node = g
      .selectAll<SVGGElement, GraphNode>('.node')
      .data(nodes, (d: GraphNode) => d.id);

    node.exit().remove();

    const nodeEnter = node
      .enter()
      .append('g')
      .attr('class', 'node')
      .attr('cursor', 'pointer')
      .on('click', (_event, d) => {
        onNodeClick(d.id);
      });

    // Node circles
    nodeEnter
      .append('circle')
      .attr('r', (d) => nodeRadius(d.degree, maxDeg))
      .attr('fill', (d) => nodeColor(d.tags))
      .attr('stroke', 'rgba(255, 255, 255, 0.10)')
      .attr('stroke-width', 1.5)
      .style('filter', 'drop-shadow(0 0 6px rgba(168, 85, 247, 0.20))')
      .style('transition', 'r 0.3s ease');

    // Node labels (show on hover only, to reduce clutter)
    nodeEnter
      .append('text')
      .attr('dy', -12)
      .attr('text-anchor', 'middle')
      .attr('fill', '#cdcddd')
      .attr('font-size', 11)
      .attr('font-family', 'Inter, system-ui, sans-serif')
      .attr('opacity', 0)
      .text((d) => d.title);

    // Merge
    const nodeMerge = nodeEnter.merge(node as any);

    // Drag behaviour
    const dragBehaviour = d3
      .drag<SVGGElement, GraphNode>()
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    nodeMerge.call(dragBehaviour as any);

    // Update simulation
    simulation.nodes(nodes);
    const simLink = simulation.force<d3.ForceLink<GraphNode, GraphLink>>('link')!;
    simLink.links(links);

    simulation.alpha(0.4).restart();

    // Tick
    simulation.on('tick', () => {
      linkEnter
        .merge(link as any)
        .attr('x1', (d: any) => d.source.x)
        .attr('y1', (d: any) => d.source.y)
        .attr('x2', (d: any) => d.target.x)
        .attr('y2', (d: any) => d.target.y);

      nodeMerge.attr('transform', (d) => `translate(${d.x},${d.y})`);
    });

    // Update legend
    updateLegend(nodes);
  }

  // -----------------------------------------------------------------------
  // Highlight a specific node
  // -----------------------------------------------------------------------
  function highlightNode(id: string | null): void {
    g.selectAll<SVGGElement, GraphNode>('.node').each(function (d) {
      const el = d3.select(this);
      const circle = el.select('circle');
      const text = el.select('text');
      if (d.id === id) {
        circle
          .attr('stroke', '#a855f7')
          .attr('stroke-width', 3);
        text.attr('opacity', 1);
      } else {
        circle
          .attr('stroke', 'rgba(255, 255, 255, 0.10)')
          .attr('stroke-width', 1.5);
        text.attr('opacity', 0);
      }
    });
  }

  // -----------------------------------------------------------------------
  return { refresh, highlightNode };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function nodeRadius(degree: number, maxDegree: number): number {
  const t = maxDegree > 1 ? degree / maxDegree : 0.5;
  return NODE_MIN_R + t * (NODE_MAX_R - NODE_MIN_R);
}

function nodeColor(tags: string[]): string {
  if (tags.length === 0) return '#555577';
  const hash = tags[0].split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return TAG_COLORS[hash % TAG_COLORS.length];
}

function updateLegend(nodes: GraphNode[]): void {
  const legendEl = document.getElementById('graph-legend');
  if (!legendEl) return;

  // Collect unique tag-colour pairs
  const seen = new Map<string, string>();
  for (const n of nodes) {
    const color = nodeColor(n.tags);
    const label = n.tags[0] || 'untagged';
    if (!seen.has(label)) {
      seen.set(label, color);
    }
  }

  legendEl.innerHTML = Array.from(seen.entries())
    .map(
      ([tag, color]) =>
        `<span class="legend-item"><span class="legend-dot" style="background:${color}"></span>${tag}</span>`,
    )
    .join('');
}
