export function orderControls(){
  return `<div data-order-controls>
    <p>The file carries the format, roles, order and response choices. Your brief and step directions stay here. Each role uses current Studio instructions.</p>
    <button type="button" data-order-save disabled>Download order ↓</button>
    <label>Preview a production order
      <input type="file" data-order-open accept=".json,application/json">
    </label>
    <p role="status" data-order-message></p>
    <ol data-order-preview></ol>
    <button type="button" data-order-use hidden>Replace order and format</button>
    <button type="button" data-order-append hidden>Add at the end and keep format</button>
  </div>`;
}
