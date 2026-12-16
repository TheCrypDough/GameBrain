// These are visual choices made by the creator. No prompt derives a complexion
// or facial features from a name, place, dialogue, character job or voice.
export const looks = {
  skin: { ochre: ['Honey', '#be7854'], sienna: ['Sienna', '#985345'], amber: ['Amber', '#d99669'],
    walnut: ['Walnut', '#744034'], umber: ['Umber', '#57352e'], peach: ['Peach', '#efb599'], rose: ['Rose', '#e29a89'] },
  hair: { ink: ['Ink', '#241d27'], teak: ['Teak', '#503134'], copper: ['Copper', '#9f4834'],
    silver: ['Silver', '#c4c4ca'], wheat: ['Wheat', '#d49a57'], tide: ['Tide', '#144d56'] },
  eyes: { pine: ['Pine', '#42766e'], amber: ['Amber', '#9b6631'], earth: ['Earth', '#673d30'], ice: ['Ice', '#6c90a2'] },
  face: { oval: ['Oval'], wide: ['Broad'], heart: ['Heart'], long: ['Long'] },
  cut: { braid: ['Side braid'], curl: ['Soft curls'], crop: ['Close crop'], bob: ['Blunt bob'] },
  beard: { smooth: ['Clean shaven'], moustache: ['Moustache'], full: ['Short beard'] },
  wardrobe: { slicker: ['Storm jacket'], flight: ['Flight jacket'], bridge: ['Bridge coat'] },
  dye: { marigold: ['Marigold', '#ed9627'], cobalt: ['Cobalt', '#335ea6'], poppy: ['Poppy', '#b43f2e'],
    lagoon: ['Lagoon', '#23747c'], navy: ['Midnight', '#293654'], plum: ['Plum', '#783752'] },
  hat: { watch: ['Fisher’s cap'], none: ['Uncovered'], visor: ['Peaked cap'] },
  makeup: { salt: ['Sun freckles'], wind: ['Windblown'], line: ['Graphite liner'], clean: ['Bare'] },
  accent: { signal: ['Signal orange', '#ef5633'], aqua: ['Ocean', '#41b7b0'], lemon: ['Lemon', '#ffc441'],
    oyster: ['Oyster', '#eddbc5'], wine: ['Wine', '#92393b'] },
  detail: { headphones: ['Radio headset'], brass: ['Brass hoops'], none: ['No accessories'] },
  expression: { alert: ['Watchful'], soft: ['Warm'], frown: ['Determined'] }
};

export const defaultLook = Object.fromEntries(Object.entries(looks).map(([key, entries]) => [key, Object.keys(entries)[0]]));
export function readLook(fields) {
  return Object.fromEntries(Object.entries(looks).map(([key, options]) => {
    if (typeof fields[key] !== 'string' || !Object.hasOwn(options, fields[key])) throw new Error('Choose an available character design.');
    return [key, fields[key]];
  }));
}
