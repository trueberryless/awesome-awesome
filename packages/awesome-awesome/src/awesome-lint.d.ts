declare module "awesome-lint/index.js" {
  export default function lint(options: {
    config?: unknown[];
    filename: string;
  }): Promise<
    {
      messages: { fatal?: boolean | null; line?: number; reason: string }[];
    }[]
  >;
}

declare module "awesome-lint/config.js" {
  const config: unknown[];
  export default config;
}
