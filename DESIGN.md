---
name: TrueWorks Ventures
description: Ready-made business systems for Excel and Google Sheets, presented as a precision trade catalogue.
colors:
  paper: "#eef0ea"
  paper-deep: "#e2e5dc"
  ink: "#111418"
  ink-soft: "#3d434b"
  ultra: "#2338c8"
  ultra-deep: "#18279a"
  ultra-pale: "#c9d0f7"
  signal: "#f2541b"
  signal-deep: "#c93d0b"
  white: "#ffffff"
typography:
  display:
    fontFamily: "Archivo, Arial Narrow, Arial, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 68"
  catalogue-number:
    fontFamily: "Archivo, Arial Narrow, Arial, sans-serif"
    fontSize: "6rem"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 68"
  headline:
    fontFamily: "Archivo, Arial Narrow, Arial, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 600
    lineHeight: 1.375
  title:
    fontFamily: "Archivo, Arial Narrow, Arial, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Archivo, Arial Narrow, Arial, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 400
    lineHeight: 1.625
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "Archivo, Arial Narrow, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 650
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 80"
rounded:
  none: "0px"
spacing:
  gutter-sm: "20px"
  gutter-md: "32px"
  gutter-lg: "40px"
  cell: "20px"
  cell-lg: "28px"
  section: "64px"
  section-lg: "96px"
components:
  button-order:
    backgroundColor: "{colors.signal-deep}"
    textColor: "{colors.white}"
    rounded: "{rounded.none}"
    padding: "12px 20px"
  button-order-hover:
    backgroundColor: "#a3300a"
    textColor: "{colors.white}"
  button-line:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "12px 20px"
  button-line-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  button-paper-on-ink:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "14px 24px"
  button-paper-on-ink-hover:
    backgroundColor: "{colors.ultra-pale}"
  sector-tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    padding: "16px"
  sector-tab-active:
    backgroundColor: "{colors.ultra}"
    textColor: "{colors.white}"
  plate:
    backgroundColor: "{colors.ultra}"
    textColor: "{colors.white}"
    rounded: "{rounded.none}"
    padding: "28px"
  input-underline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    height: "48px"
---

# Design System: TrueWorks Ventures

## Overview

**Creative North Star: "The Trade Catalogue"**

The home page reads as a printed precision catalogue of business systems. Every system is a numbered part: it gets a catalogue number set large in condensed caps, a spec table with dotted price-list leaders, a price, and an order button. Illustrations are numbered plates (Fig. 1, Fig. 2) printed in ultramarine with a faint registration grid and white line work. The page is dense in the way a parts catalogue is dense: ruled cells, running heads, tallies, coupons with tear lines. It is never airy in the template-store way.

Colour is rationed by job. Cool newsprint paper and near-black ink carry nearly everything. Ultramarine owns structure: whole plates, full-bleed bands, the active index tab, catalogue numbers. Signal orange belongs to buying and to the moment of commitment (the order button, the "Sent" stamp, the focus ring), and its deep shade marks errors and reductions. One family, Archivo, speaks in two voices through its width axis: condensed heavy caps for numbers and headings, normal width for reading.

Scope: this system governs the home page only (`src/app/(site)/page.tsx`, everything inside the `.catalog` wrapper). The site header, footer and all other routes still use the earlier navy and gold Segoe UI system defined in the upper part of `src/app/globals.css`; that system is not documented here and the two must not be mixed inside one surface.

**Key Characteristics:**
- Square corners everywhere; structure comes from rules, not radius or shadow.
- Three rule weights: a 3px ink head rule, a 1.5px ink frame, a 1px ink-at-25% hairline.
- Catalogue numbers (TW-101, TW-HOS-007) as display-scale navigation.
- Ultramarine plates with a 24px white grid at 7% opacity.
- Dotted leaders between a spec name and its value; perforated tear lines on coupons.
- Tabular figures on by default.
- Mechanical, sequential motion: sheets assemble top first, leader lines draw after them.

## Colors

A cool newsprint ground and graphite ink, one structural blue and one buying orange, each held to its job.

### Primary
- **Ultramarine** (ultra): Structure. Fills whole plates and full-bleed bands (the figures tally, the terms band, the sample coupon's stub), marks the active sector tab, and sets every catalogue number on paper. Also the text selection colour.
- **Deep Ultramarine** (ultra-deep): Ultramarine text that sits on a pale ultramarine tint, such as the TrueWorks column in the comparison table.
- **Pale Ultramarine** (ultra-pale): Secondary text on ultramarine (spec names, notes, captions), the hover tint for inactive sector tabs, and the hover fill of the paper button on ink.

### Secondary
- **Signal Orange** (signal): The "Sent" rubber stamp and the 2px focus outline. Buying actions use the deep cut so their white labels pass AA.
- **Deep Signal** (signal-deep): Order buttons ("Add to order", "Send my free sample"), form error text and border, and the "Reduced" sale label.

### Neutral
- **Newsprint** (paper): The page ground; also the paper button on the ink back cover and the selected state of coupon options.
- **Deep Newsprint** (paper-deep): Alternate section ground (sector index, letters, founder note), inactive sector tabs on small screens, and loading placeholders.
- **Graphite Ink** (ink): All primary text, every rule and frame, the back-cover band, and the selected letter in the testimonial index.
- **Soft Ink** (ink-soft): Body copy, notes, spec names, running heads.
- **White** (white): Text and line work on ultramarine; the inside of coupons, entry thumbnails and the testimonial sheet.

Rules are drawn in ink at reduced strength rather than with separate grey tokens: ink at 25% for cell hairlines, 20% for spec-row dividers, 22% (via `color-mix`) for dotted leaders and perforations at 45% opacity. On ultramarine the same jobs fall to white at 40% (rules) and 35% (leaders).

### Named Rules
**The Rationed Colour Rule.** Ultramarine is structure, orange is buying. If an element is neither a structural plate or band nor a buying action, focus or commitment state, it is ink on paper.

**The Whole Plate Rule.** Ultramarine is applied as a full field (a plate, a band, an active tab), or as text on paper. It is not used for thin accents, borders on paper, or decorative dots.

## Typography

**Display Font:** Archivo at 68% width (with Arial Narrow, Arial)
**Body Font:** Archivo at normal width (same fallbacks)
**Label Font:** Archivo at 80% width

**Character:** One grotesque on its width axis. The condensed, 800-weight uppercase cut is the catalogue's printed voice for numbers and headings; the normal width is a plain, readable body. Archivo is loaded through `next/font` with its `wdth` axis and exposed as `--font-archivo`; the `.catalog` scope forces it onto headings over the site-wide face.

### Hierarchy
- **Catalogue number** (800, 68% width, 4.5rem mobile to 6rem in the hero; 2.6 to 3.6rem on the lead entry; 1.3 to 1.75rem in tabs and entries, line-height 0.9, ultramarine on paper): the part number. It is navigation and identity, so it is always the largest thing in its cell.
- **Display** (800, 68% width, uppercase, 2.75rem / 3.75rem / 4.5rem across sm and lg, up to 5.5rem on the back cover, line-height 0.9, -0.01em, balanced wrap): section heads and system names.
- **Headline** (600, 1.35rem to 1.6rem, line-height 1.375, max 26ch): the hero's plain-sentence h1, set at normal width.
- **Title** (700, 1.35rem to 1.6rem, tight line-height): step titles, product names in the lead entry. Compact entries step down to 600 at 1 to 1.1rem.
- **Body** (400, 0.95 to 1.05rem, line-height 1.625, soft ink, 40 to 62ch): notes, blurbs, letters. Testimonial quotes run larger at 1.2 to 1.4rem in full ink.
- **Label** (650, 80% width, 0.75rem, 0.06em tracking, uppercase): running heads, figure captions ("Fig. 1 · Exploded view"), field labels ("Cat. No.", "Send it to"), table column heads, assurances.
- **Price** (700, 1.25rem in entries, 1.5 to 1.875rem in coupons and lead entries, ink): always beside its order button.

### Named Rules
**The One Family Rule.** Contrast comes from Archivo's width axis and weight, never from a second family. Condensed for what you scan, normal for what you read.

**The Label Is A Field Rule.** The uppercase label names a value, a figure or a column (Cat. No., Fig. 2, In stock). It never floats above a section heading as a tagline.

## Layout

A 1440px catalogue page with side gutters of 20px, 32px from 640px and 40px from 1024px. Sections stack with 64px vertical padding, 96px from 1024px; full-bleed ultramarine and ink bands carry the same inner container.

Grids are ruled, not gapped. Entry grids are one, two then three columns, drawn with a top and left hairline on the container and right and bottom hairlines on each cell, so every cell closes cleanly. The lead entry spans two columns and two rows. Two-column compositions use asymmetric fractions (0.9/1.1, 5/7, 1.15/0.85, 1.3/0.7) rather than halves. The hero is a three-column catalogue page at 1024px and up: a 190px vertical sector index, the catalogue page, and the plate at slightly greater width. Below 1024px the sector tabs become a horizontal scroller and the columns stack: tabs, page, plate.

Cell padding is 16 to 20px on phones and 20 to 32px from 640px. Every catalogue page opens with a running head: a hairline-ruled strip of labels (publisher, format, "Page 1 of 4").

### Named Rules
**The Running Head Rule.** Sections open on a 3px ink rule with the display heading beneath it and an optional note set against the right margin at up to 22rem. The rule, not empty space, is what separates sections.

## Elevation & Depth

The system is flat. Depth is printed, not lit: tone shifts between paper and deep paper, full-field ultramarine plates, ink bands, and the isometric line drawing inside Fig. 1. Layers are separated by rules and frames. No component, button or card carries a shadow, and there are no hover lifts beyond a 1px press-down on the order button.

### Named Rules
**The Printed Depth Rule.** If something needs to stand forward, give it a frame (1.5px ink), a field (ultramarine or white on paper) or a tear line, not a shadow.

## Shapes

Square corners throughout (0px). The recurring forms are print forms: the heavy head rule, the 1.5px ink frame, dashed coupon borders (1.5px dashed ink at 60%, or 2px dashed ink on the free-sample coupon with a scissors mark breaking the top edge), dotted perforation lines (2px, 9px pitch, ink at 45%), dotted price-list leaders, square checkboxes drawn as 20px ink boxes with a stroked tick, and the 56px square step-number box. Circles appear only inside plates, as numbered callouts on leader lines.

## Components

### Buttons
Square, plainly worded, with an arrow or plus icon after or before the label.
- **Shape:** Square corners (0px).
- **Order (primary):** Signal orange field, white 600-weight text, 12px by 20px (lg) or 8px by 14px (entries); 48px tall in forms. Used only to add to an order or send the free sample.
- **Hover / Focus / Active:** Background darkens from deep signal to #a3300a over 160ms; 1px press-down on active; 2px signal outline at 3px offset on focus; 60% opacity when disabled.
- **Line (secondary):** 1.5px ink border, ink text, transparent; fills with ink and turns text to paper on hover (160ms). Browsing actions and the testimonial arrows (44px squares).
- **Paper on ink:** On the ink back cover, a newsprint field with ink text that tints to pale ultramarine on hover, beside a 1.5px paper-outline twin.
- **Text link:** 600-weight ink with a 1px underline at 0.2em offset.
- **Contrast:** order buttons sit on deep signal (#c93d0b) so white labels clear 4.5:1; bright signal is never a text background at button sizes.

### Cards / Containers (catalogue entries)
- **Corner Style:** Square.
- **Background:** Paper, with white thumbnails framed in ink at 20%; a missing image falls back to a grid-printed ultramarine plate.
- **Shadow Strategy:** None (see Elevation & Depth).
- **Border:** Shared hairlines from the ruled grid.
- **Internal Padding:** 16px phones, 20px from 640px; the lead entry 20 to 28px.
- **Anatomy:** catalogue number, thumbnail, name, two-line blurb, label line (format · category), then price and order button pinned to the bottom. On phones the compact entry becomes a row with an 88px square thumbnail.

### Inputs / Fields
- **Style:** Underline only: 2px ink bottom border, transparent ground, no side padding, 48px tall, 1.05rem text.
- **Focus:** Underline turns ultramarine.
- **Error:** Underline and message in deep signal with an alert icon.
- **Choices:** Option tiles with a 1.5px border (ink at 30%, full ink and paper fill when selected), square tick box.

### Navigation (sector index tabs)
- Vertical tablist at 1024px and up, horizontal scroller below. Each tab is a catalogue number in display type over the sector name. Active: ultramarine field, white number, pale-ultramarine sector name, with a 3px white progress bar running the 8 second autoplay. Inactive: transparent (deep paper on small screens), hover to pale ultramarine. Arrow keys, Home and End move between tabs.

### Spec Table
A definition list where each row is name, dotted leader, value (600 to 700 weight), divided by hairlines under a 1.5px ink top rule. On plates the names are pale ultramarine and the leader is white at 35%.

### Plate (signature)
An ultramarine figure with a 24px white registration grid at 7%, a label header ("Fig. n · Title" left, catalogue number right) over a white-40% rule, the drawing, an optional spec table, and a small pale-ultramarine caption that states sample data as sample data. Drawings are white line work: isometric sheets with a dash-dot centre line, numbered circle callouts and elbowed leader lines to condensed uppercase part names.

### Order Coupon (signature)
A dashed-border box on white at 60% holding a label line ("In stock · catalogue number"), product name, price and the order button. The free-sample version is a full coupon: 2px dashed border, scissors at the top edge, a dashed divider to an ultramarine stub listing what the sample tracks, and an orange "Sent" rubber stamp (condensed caps, 3px orange frame, multiply blend, rotated -12deg) on success.

### Motion
Mechanical and sequential. Easing is a long exponential out, `cubic-bezier(0.16, 1, 0.3, 1)`. Slides cross with a short horizontal shift (28px in, 20px out, 450ms). Plate sheets drop in one at a time, top first (700ms, 140ms stagger), and each leader line draws after its sheet (500ms). The stamp lands with a slight overshoot (350ms). Every motion is skipped under reduced motion, and autoplay stops while hovered or focused.

## Do's and Don'ts

### Do:
- **Do** keep every corner square and separate things with the three rule weights (3px ink head rule, 1.5px ink frame, 1px ink at 25% hairline).
- **Do** give every system a catalogue number in condensed caps, in ultramarine on paper.
- **Do** set specifications as name, dotted leader, value.
- **Do** caption every illustration as a numbered figure and label sample figures as sample data.
- **Do** reserve signal orange for adding to an order, sending the sample, the confirmation stamp and focus.
- **Do** wrap new home-page content in the `.catalog` scope so Archivo, tabular figures and the scoped focus ring apply.

### Don't:
- **Don't** use rounded corners, drop shadows or hover lifts on catalogue components.
- **Don't** put orange on navigation, decoration or informational highlights.
- **Don't** add a second typeface; vary Archivo's width and weight instead.
- **Don't** place an uppercase label above a section heading as a tagline.
- **Don't** bring the navy and gold Segoe UI tokens, or the site `accent` colour, into the catalogue scope.
