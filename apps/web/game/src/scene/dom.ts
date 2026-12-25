// The two element builders that the scene views share.

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text = '', className = '') {
  const node = document.createElement(tag);

  node.textContent = text;
  node.className = className;

  return node;
}

export function button(label: string, onClick: () => void, className = '') {
  const node = element('button', label, className);

  node.type = 'button';
  node.addEventListener('click', onClick);

  return node;
}
