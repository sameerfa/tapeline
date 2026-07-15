// esbuild's text loader turns `.html` imports into strings.
declare module "*.html" {
  const content: string;
  export default content;
}
