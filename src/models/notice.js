/** Tells the player that something could not be loaded, with a button to try again. */
export function failed(element, text, label = 'Reload') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'reload';
  button.textContent = label;
  button.onclick = () => location.reload();
  element.replaceChildren(document.createTextNode(`${text} `), button);
  element.hidden = false;
}
