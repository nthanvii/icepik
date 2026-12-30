// The two parts of a file of texts (text-parts.cjs).
declare module "*.json?first" {
  const messages: Record<string, string>;
  export default messages;
}
declare module "*.json?later" {
  const messages: Record<string, string>;
  export default messages;
}
