export type SVGAttributes = Record<string, string | number>;

export const createSVGElement = <Tag extends keyof SVGElementTagNameMap>(
  tag: Tag,
  attributes: SVGAttributes = {},
): SVGElementTagNameMap[Tag] => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attributes).forEach(([key, value]) => {
    element.setAttribute(key, String(value));
  });
  return element;
};
