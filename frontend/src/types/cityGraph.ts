export type Category = "ai" | "infra" | "api" | "frontend" | "data" | "core";
export type NodeKind = "file" | "class" | "function";
export type Depth = "deep" | "structural";

export interface CityNode {
  id: string; kind: NodeKind; name: string; file: string; package: string; district: string;
  loc: number; complexity: number; fanIn: number; fanOut: number; exports: number;
  category: Category; health: number; trafficWeight: number; churn: number; dead: boolean;
  code: string; depth: Depth;
}
export interface CityEdge { from: string; to: string; kind: "import" | "call"; weight: number; }
export interface District { id: string; name: string; category: Category; members: string[]; color: string; }
export interface EntryPoint { id: string; label: string; kind: "route" | "command" | "main"; node: string; }
export interface FlowStep { file: string; label: string; desc: string; }
export interface Flow { id: string; name: string; entryPoint: string; path: string[]; description: string; steps: FlowStep[]; }
export interface Stats { files: number; functions: number; edges: number; loc: number; entryPoints: number; }
export interface CityGraph {
  repo: string; generatedAt: string; languages: string[];
  nodes: CityNode[]; edges: CityEdge[]; districts: District[];
  entryPoints: EntryPoint[]; flows: Flow[]; stats: Stats;
}
