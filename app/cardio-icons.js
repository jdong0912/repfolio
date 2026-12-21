// Repfolio · seven original cardio pictograms. Static, self-contained SVG markup.
// Example: button.innerHTML = cardioIcons.hike; set the button's CSS color/size.
const shapes = {
  // Inclined treadmill: the moving deck is cut from the chassis.
  incline: `<path fill-rule="evenodd" d="M2.9 15.8 16.8 11l1.3-5-3.9.6-.4-1.9 5.1-.9q1.9-.3 1.5 1.5l-1.6 6 .8-.2c2.8-.7 4.1 3.4 1.3 4.5l-3.1 1.1 2.2 2.1q.9 1-.5 1H5.1c-3.7.4-4.8-3.1-2.2-4Zm1.8 1.1q-.8.3-.6.8.2.6 1 .3l14.9-5q.8-.3.6-.8-.2-.6-1-.3Z"/><path d="m4.8 12 3.3-1.2m1.9-.6 1.4-.5" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>`,
  // Stair climber: recessed treads, a separate handrail, a small rolling foot.
  stairs: `<path fill-rule="evenodd" d="M3.2 16.7h3v-3.3h3.3V10h3.3V7.7h2.6q1.1 0 1.4 1l3.6 10.4q.4 1.2-.9 1.2H3.2q-1 0-1-1v-1.6q0-1 1-1ZM14 12.3h1.7l1.7 5h-1.7Z"/><path d="M4.1 13.5v-2.1c0-1.2.4-1.7 1.2-2.5l5.9-5.3a3.5 3.5 0 0 1 2.2-.9h1.9q1.5 0 1.9 1.4l.7 2.6" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>`,
  // Running: heel-strike silhouette, contrasting heel and curved outsole.
  run: `<path fill-rule="evenodd" d="M5.9 4.9q.7-.8 1.4.1l1.3 1.5q1.3 1.4 2.6.2l1.5-1.4q.9-.8 1.3.4l.6 1.7-2.1.9.5 1.1 2.2-.8.7 1.3-1.9.9.6 1.1 2-.8q1.1 1.3 3.4 2.1 2.4.8 1.8 3.1c-3.3.8-5.4.4-8.5-1.6l-8-5.2q-.8-.5-.4-1.5Zm.6 2.4-.2 1.3 3.6 2.1.5-1.2z"/><path d="m3.5 10.4 8.8 5.7c3.4 2.2 6.2 2.7 9.5 1.7M2.1 14.4l3.1 2M3 18.2l2 1.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5"/>`,
  // Row ergometer, side elevation; the flywheel is an open spiral.
  row: `<path fill-rule="evenodd" d="M5.4 15.3 3.6 13.9c-3.4-3-1.5-8.1 2.7-8.4 3.9-.4 6.1 3 4.7 6.4l-1.2 2.7 10.6 1.1q1.7.2 1.4 1.6l-.4 2.1H19l.4-1.9-12.3-1.2-1.6 3.1H2.9Zm1-8c-2.3.1-3.4 2.2-2.9 3.7.5 1.8 2.5 2.6 4 1.9q.7-.4.4-1-.3-.5-1-.3c-1.2.5-2.4-.6-2.3-1.7q.2-1.2 1.7-1.4.7-.1.7-.7t-.6-.5Z"/><path d="m10.9 9.1 2.4-1.9m-.5-.7 1.2 1.4m1.1 5.1 3.6.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
  // Trail pack: lid and front pocket carved out of a rounded silhouette.
  hike: `<path fill-rule="evenodd" d="M7.8 5V4a2.5 2.5 0 0 1 5 0v.9c2 .3 3.2 1.6 3.5 3.9l1 8.2q.5 4-3.5 4H5.7q-3.2 0-2.8-3.2l1-8.9q.3-3 3.9-3.9Zm1.4-.2h2.2v-.7a1.1 1.1 0 0 0-2.2 0Zm-3.5 2-.2 1.8c1.4 1.4 3.6 1.9 5.5 1.5l-.1 1.2 1.5.1.1-1.7q1.2-.5 2-1.4l-.4-1.6q-1.3 2.2-4 2.2-2.6 0-4.4-2.1Zm1.1 7.4h6.1v-1.4H6.9Z"/><path d="m21 5-2.7 15m2.8-16.2-.4 2.5m-2.1 11.9 1.3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  // Road bicycle: hollow wheels, stepped drop bars, compact frame triangle.
  ride: `<g transform="translate(.72 .72) scale(.94)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="1.7" d="M8.8 15.7a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 0 1 7.4 0Zm13.7 0a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 0 1 7.4 0Z"/><path stroke-width="1.55" d="m5.1 15.7 3.5-6.8 3.2 6.8H5.1l6.7.1L17 8.6l1.8 7.1m-10.2-7 7.8-.5m-7.9.6-.7-1.7m8.5.9-.6-2q-.3-.9.6-1h1.6q1.7 0 1.4 1.6"/><path stroke-width="2.05" d="m6.2 6.7 3.1-.2"/></g>`,
  // High–low–high pulses: work intervals separated by a lower recovery interval.
  hiit: `<path fill-rule="evenodd" d="M2.3 19.2 4.9 7.7q.16-.7.88-.94l3.18-1q.98-.3.76.7L7.04 19.9H3q-.87 0-.7-.7Zm4.2-9.85-.53 2.22 1.13-.3.53-2.24Zm2.12 9.81 1.4-5.93q.22-.94 1.18-.94h2.59q.83 0 .63.78l-1.63 6.83H9.26q-.82 0-.64-.74Zm5.77-.06 2.68-11.4q.16-.7.88-.94l3.18-1q.98-.3.76.7L19.21 19.9h-4.18q-.83 0-.64-.8Zm4.3-9.76-.53 2.23 1.14-.3.53-2.24Z"/>`,
};
const wrap = (body) => '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">' + body + '</svg>';
export const cardioIcons = Object.freeze(Object.fromEntries(Object.entries(shapes).map(([key, body]) => [key, wrap(body)])));
