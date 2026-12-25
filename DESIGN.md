---
name: Next Dollar
description: The paycheck is a slip of paper, and the last piece is the answer.
colors:
  ground: "#b0cde0"
  sky: "#cfe1ee"
  haze: "#f1f6fa"
  paper: "#ffffff"
  share: "#dce9f1"
  ink: "#14202b"
  ink-soft: "#44535f"
  copy-yellow: "#ffd23f"
  copy-yellow-soft-ink: "#4a3f10"
  ground-dark: "#0e1922"
  paper-dark: "#243542"
  share-dark: "#355067"
  ink-dark: "#edf3f7"
  ink-soft-dark: "#b3c2cd"
  copy-yellow-dark: "#f5c62e"
typography:
  answer:
    fontFamily: "Archivo, sans-serif"
    fontSize: "min(7.5rem, 31vw)"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.04em"
  result:
    fontFamily: "Archivo, sans-serif"
    fontSize: "min(3.25rem, 13vw)"
    fontWeight: 800
    lineHeight: 1.05
  instruction:
    fontFamily: "Archivo, sans-serif"
    fontSize: "min(1.625rem, 13vw)"
    fontWeight: 700
    lineHeight: 1.15
  body:
    fontFamily: "Archivo, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
  note:
    fontFamily: "Archivo, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  paper: "20px"
  button: "14px"
spacing:
  tear: "10px"
  screen: "16px"
  piece: "18px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.copy-yellow}"
    rounded: "{rounded.button}"
    height: "56px"
---

# Design System: Next Dollar

## Overview

**Creative North Star: "The Slip"**

The owner picked Slip on 2026-12-23 over two other working screens. Sentence put the answer and the math in plain sentences. Split let you drag a line between two halves.

The paycheck is one piece of paper. Bills drop off it one at a time while the number counts down. What's left turns yellow and becomes the instruction. The owner picked this version, Drop, on 2026-12-24 over Pull (drag every bill off) and Rip (swipe each one). The slip, the two weeks and the number are the same paper changing shape, so all three use the values in this file.

This is an app people use on payday, tired and one-handed. The paper gives it type, color, shading and one tear. Everything else is an ordinary, familiar control.

## Colors

Cool blue-gray and white paper, with one strong yellow that means "this is your answer."

- **Copy Yellow** (#ffd23f, dark #f5c62e): the instruction piece, and the label on its button. Text on it is always dark ink, in both themes.
- **Sky** (#cfe1ee to #f1f6fa, dark #0a1219 to #15242f): the page behind the cards, almost white so the cards feel light. **Ground** (#b0cde0, dark #0e1922) shows through the perforations.
- **Paper** (#ffffff, dark #243542): the paycheck and its pieces.
- **Share** (#dce9f1, dark #355067): shading that shows a piece's part of the paycheck.
- **Ink** (#14202b, dark #edf3f7) and **Soft Ink** (#44535f, dark #b3c2cd): text and smaller notes.

Light or dark follows the phone's setting. There is no switch in the app.

**The One Yellow Rule.** Yellow belongs to the answer. Nothing else on the screen may be yellow. Once the instruction is done, the yellow piece drops away and plain paper is left.

## Typography

**Font:** Archivo, saved in `fonts/` so it works offline. Numbers are tabular, so they line up and don't shift as they change.

- **Answer** (800, up to 7.5rem): the dollar amount, always the largest thing on the screen.
- **Result** (800, 3.25rem): what happened after done or skip.
- **Instruction** (700, 1.625rem): the words around the amount.
- **Body** (400 to 700, 1rem) and **Note** (400, 0.875rem): piece names, reasons and due dates.

All text except the answer grows with the phone's text size. The answer stops at 31% of the screen width, and longer amounts get smaller digits, so it stays on one line. Headings stop at 13% so long words never split.

## Layout

One column, up to 30rem wide, with 16px margins. The bills come first, then the answer, which fills the rest of the screen with its buttons at the bottom, near the thumb. If text is large, the page grows and scrolls. On screens 760px tall or less, spacing tightens so every button stays in view on phones 375px wide and up. More than four pieces fold the bills into one piece that opens.

Entering a paycheck shows one whole piece of paper with nothing torn off.

## Elevation & Depth

One light from above. Paper has a bright top edge and one soft shadow on the ground, tinted blue, never black in light mode. Home and the bills under it share one shadow, so they read as one sheet. Nothing on top of the paper has a shadow.

The owner asked for a more beautiful look on 2026-12-24. Before that, the paper was flat.

## Shapes

- Cards have 20px corners and buttons have 14px.
- Perforations are rows of small holes, 10px apart, between pieces.
- Torn edges are half circles on the same 10px spacing, matching on both sides.

**The True Share Rule.** Shading width is the exact share of the paycheck: half the check reaches halfway. Every row keeps the same height, and opening the math never changes another piece's size.

## Components

- **Piece:** name and due date on the left, amount on the right, at least 48px tall. Tap it to see the math right below it. Each one opens and closes on its own.
- **Home:** three cards, each about one thing: the number (with "I got paid"), the goal, and the bills still to come. More than three bills fold into one row. Before adding anything here, take something out.
- **Adding bills:** tap every bill you pay, then a screen for each: type the amount, tap the day, and the next one comes up. Picked bills show a check mark, not only a color.
- **What the app already knows** is one line with "Change" at the end, not a row of fields. The fields open only when someone asks.
- **A guess** (other bills) always says it's a guess.
- **Goal bar:** 56px tall, on the answer and in Progress. Its length is the true share of the goal. A line of perforations marks where the goal stood before this move.
- **Goal card on home:** the goal, its bar and one line: what this payday added, or how many steps are left until investing. It opens Progress, which has the rest. Only real dollars: no streaks, badges or confetti.
- **The road to investing:** one short piece for each goal, in the person's order. Solid is done, outlined is now, pale is ahead. On Progress and Profile.
- **Bank files:** CSV, OFX or PDF, several at once, all read on the device. A PDF is checked against the statement's own balances, and the app says so when they don't match.
- **Bills from a bank file:** they go on the list by themselves, then a card shows what was added. A bill changed or removed by hand is never changed back. One undo takes back the whole file.
- **Net worth:** one row in home's goal card opens it. Below zero, home shows how it's moving, not the number. Listing something someone already had is never shown as a gain. The line steps, because the total only changes when something happens.
- **Banks (test only):** pretend banks, on the computer running `serve.js`. The live app has no server and shows no bank button. Balances fill in savings, investing, debts and net worth; anything changed by hand stays as typed. Real banks wait for a hosted server, a privacy policy and a security review.
- **Spending:** the total, then each category with a thin bar showing its share. Neutral words only ("$12 more than the month before"), never good or bad.
- **The walkthrough:** four pages, one idea each, told with one made-up paycheck, then a page that asks a name. Swipe or tap. Skip is always there, and My plan can play it again. Each picture plays once.
- **Asking a name:** at the end of the walkthrough, or once on home. "Not now" is remembered.
- **The two weeks:** the same sheet and the same number in the same place. The line drops at each bill as a row of tear dots. The words under the number always add up to it.
- **Outline button:** an action that's available but not needed right now, like "I got paid" on home.
- **Unpaid bills:** what a check couldn't reach stays on home and comes first next payday, until the person says it's paid.
- **Dotted underline:** marks every amount that opens its math (on home, that's the day by day view), using the same dots as the perforations. Never put it on a number that does nothing.
- **Answer piece:** the amount, where it goes, one sentence on why, then the buttons.
- **Primary button:** dark ink on yellow, 56px tall, one per screen.
- **Quiet buttons:** text only, 48px tall, 8px apart.
- **Amount field:** the answer becomes editable in place. Errors appear as text below it and clear as soon as the person types.
- **Undo:** always shown after done or skip.

## Motion

- **The slip** plays once per payday, in about 3 seconds. The whole paycheck holds still for half a second first. Bigger bills take a little longer to go.
- One number drives everything, so the slip can be caught, dragged back or skipped at any moment. 84px of finger travel takes out one bill. A flick takes the rest. Letting go settles with a 0.55s spring and no bounce.
- The big number never leaves its place. It counts down, then grows into the answer.
- A move marked as done drops away the same way (420ms). Undo, Skip, Cancel and Change amount never animate.
- Opening the two weeks draws the line from the left in 260ms. The number swaps without counting, because it now means something else.
- On home, the number counts for 280ms only when its own amount changed.
- Holding the slip still pauses it. Only a quick tap skips.
- Right after Done, the goal bar on home grows from where it stood to where it is now (700ms, once).
- A new screen glides in from the side (240ms), and going back comes from the other side. Cards rise one after another, 40ms apart. Spending bars grow once (500ms).
- Math opens in 200ms. Buttons press in 140ms.
- With reduced motion on, finished results show at once.

## What we learned from others

The owner likes Copilot Money and Robinhood (2026-12-24). Taken from Robinhood: one huge number, very little else, and motion only when a number changes. Taken from Copilot Money: say how it's going in one short line next to a simple picture. Left out: their colors and layouts, and anything that makes money feel like a game.

## Do's and Don'ts

### Do:

- **Do** say the person moves the money: "You move the money in your bank app."
- **Do** say what happened in plain words: "Nothing moved this time."
- **Do** keep every part of the paycheck visible, so the pieces add up to the total.
- **Do** show the full size of a bill when only part of it is held: "held toward $1,310."
- **Do** ignore taps for half a second after a new step appears, so a double tap can't answer it. Closing the two weeks is the exception.
- **Do** keep what someone typed when they go back, get interrupted or change their plan.

### Don't:

- **Don't** use size, height or shading that misstates an amount. One exception: on the slip, a bill too thin for its own name gets one line of height.
- **Don't** add badges or decoration to the paper. If something doesn't show a real date or amount, leave it out.
- **Don't** use color as the only sign of anything.
