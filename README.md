# burstpoint

See how much longer each text in your app can get before the layout breaks. Then keep it that way.

Sample data is short and tidy, and real data is not. burstpoint lengthens the text on your running page, watches for the first character that breaks something, and puts the page back before the browser paints.

## Install

burstpoint is a prototype, and is not on npm yet. Install it from GitHub, with Playwright for the command line:

```sh
npm i -D github:hartz89/burstpoint playwright
npx playwright install chromium
```

It needs Node 22.6 or later.

## 1. In your app

```ts
// vite.config.ts
import burstpoint from 'burstpoint/vite';
export default defineConfig({ plugins: [react(), burstpoint()] });
```

Press **Check text room** in the corner of your dev server, or Alt+Shift+T. Each text that is tight gets a label: **+12** means that twelve more characters fit. Select one to:

- see which component, prop and file it comes from, such as `OrderRow · order.customer.name`
- drag its length, and watch it break in place
- try a fix on the live page. Fixes come in two kinds, *let it wrap* and *shorten it*, as CSS or Tailwind classes. Each was tested at several lengths, and leaves the page as it looks today
- copy the whole finding for a coding agent

**Measure every width** finds where your layout changes, and measures each text on both sides of every breakpoint: "up to 760px: +1, 761 to 1000px: fits, from 1001px: +12". It does this in a hidden copy of the page, so your app loads a second time, and state held only in memory is not carried over.

The slider lengthens every text at once. A red **!** marks other broken invariants, such as low contrast or a button with no name.

Text from data should hold twice its length, or 40 characters. Fixed copy should hold what translation adds, by the [averages that W3C publishes](https://www.w3.org/International/articles/article-text-size). Nothing is added to production builds. Without Vite, `import 'burstpoint/live'` in a file that only development loads.

## 2. On any running page

```sh
npx burstpoint http://localhost:5173
```

This needs no setup in the app, and works with any framework. It measures both sides of each breakpoint between 360 and 1440px. Use `--widths 360,768,1280` to choose your own. Component names are for React only.

## 3. In CI

Describe a component's props once, and burstpoint renders thousands of combinations, looking for one that breaks an invariant that should hold for almost any component. There are no baseline screenshots, and no assertions to write.

```tsx
// PlanCard.proof.tsx
import { bool, oneOf, proof, text } from 'burstpoint';
import { PlanCard } from './PlanCard';

export default proof('Plan card', {
  props: {
    name: text.title({ max: 40 }),      // the longest value you promise to support
    price: text.money(),
    tone: oneOf('plain', 'featured'),
    loading: bool(),
  },
  render: (props) => <PlanCard {...props} />,
});
```

```sh
burstpoint init src/PlanCard.tsx    # draft that file from the component's prop types
burstpoint                          # check every *.proof.tsx
burstpoint --update                 # accept what is there now, in burstpoint.lock.json
```

```
✗ Plan card · 16 of 19 invariants hold
    Text is never cut off
      name holds 14 of 40 characters at 200px (german). Then 5px of text is cut off at the side
      fix h3 { overflow-wrap: anywhere; height: auto; min-height: 50px } → holds 40
```

It also writes `.burstpoint/index.html`, where each fault is replayed on the live component.

## The invariants

| Layout | Access | Controls | Behaviour |
|---|---|---|---|
| Text is never cut off | Text has enough contrast | Nothing covers or hides a control | It never throws |
| Text stays inside its box | Every control and image has a name | Whatever can be clicked can be focused | `undefined`, `NaN` and `[object Object]` never show |
| Nothing runs outside the component | Roles and ARIA attributes are valid | Keyboard focus is visible | Every text prop reaches the page |
| Text never overlaps other text | Targets are 24px, or well spaced | Focusing a control moves nothing | Changing a prop gives the same result as starting with it |
| Text is never squeezed into a sliver | | | The same props give the same result |
| Turning a state on does not change the size | | | Unmounting cleans up listeners and timers |

The Access column is [axe-core](https://github.com/dequelabs/axe-core). Add your own rules with `invariants`, and switch off the ones that a component breaks on purpose with `allow`:

```tsx
allow: ['resized'],
invariants: { 'one primary action': (root) => root.querySelectorAll('.primary').length > 1 && 'more than one primary button' },
```

## Breakpoints

Layouts tend to break in the last few pixels before they change. So burstpoint reads the breakpoints from the CSS in use on the page (`@media` and `@container`, nested or not) and from `matchMedia` calls, and tests 1px either side of each. Breakpoints for classes that nothing on the page uses are ignored. In CI, contrast, names, focus and clicks are checked once in every layout. Without a `max` in `widths`, breakpoints up to 1600px are included.

Not covered: breakpoints on height or orientation, touch versus mouse, and stylesheets from other sites, which the browser will not let a page read. On a URL, burstpoint says when it met one of those.

## What it tries

1. **Every text length** from 1 to `max`, one character at a time, in every state, at each width, in several kinds of text (long words, no spaces, Japanese, Arabic). It stops at the first failure, so "holds 34" means that 1 to 34 were all rendered, for that text.
2. **Every state** (up to 48 combinations of enum and boolean props; beyond that, one change at a time).
3. **User settings**: wider text spacing, 200% text, right-to-left pages, and dark mode if the component has one.
4. **Clicks**: every control, then random walks of up to four clicks, cut down to the clicks that matter.
5. **Values together**: random combinations of values that each hold alone, shrunk to the smallest that breaks.
6. **Fixes**: for text faults it tries CSS changes on the live component, prefers one that leaves normal content untouched, and measures every length again with it applied.

A component with no free text has a finite number of cases, so all of them are rendered at each width.

## In CI

Without a lock file, any fault fails the run. With one, only a *new* fault does, or a component that holds less text than before: `title (words) at 320px: 34 → 21`. This lets you adopt it on a codebase that already has faults. Text widths depend on fonts, so the lock records them, and burstpoint refuses to compare across machines whose fonts differ. Use one container image.

## Limits

- The overlay changes text in the page, not in your app. Layout that JavaScript computes from the text is not recomputed.
- The overlay finds the breaking length by sampling and then closing in. The length it gives does break, but a shorter one might too. The CI mode tries every length.
- This is testing, not proof. "Held" means that no case tried broke it.
- Only Chromium, and only React 18 or later.
- `keyboard` needs a pointer cursor, or a click that visibly changes something. A handler that only calls your callback, with no pointer cursor, is missed.
- Overlaps are reported for text in normal flow only. Positioned elements usually overlap on purpose.
- It does not check hover styles, animation, keyboard patterns such as Escape or focus traps, server rendering, or how things *look*.
- Text that is shortened with an ellipsis or a line clamp counts as deliberate.
- Fixes set CSS on one element. They are a starting point, not a design decision.

## Development

`npm test` needs Playwright's Chromium. Each invariant has a fixture that breaks it and nothing else, and there are fixtures that must stay silent. `study/` runs it on 30 components from MUI, Ant Design, Mantine, React Bootstrap and Radix Themes.
