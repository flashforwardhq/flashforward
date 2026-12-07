# Submitting to a directory: how forms really behave

Every directory is different, but the forms are built from the same few parts. When something doesn't work the way
you expect, it is almost always one of the patterns below: recognise it, use its fix, and keep going. A person with
a browser would get through; you can too.

## Your two ways of seeing the page

- **The snapshot** (the page's text and its list of elements with IDs) is fast and exact: use it first.
- **The screenshot** shows what a person sees. Take one whenever the snapshot and the page seem to disagree: a field
  you expect isn't listed, a click fails or does nothing, a step seems stuck, or you're about to give up. Anything you
  can see in it you can click (`click_at` with a point of the picture, or the `computer` tool's click) and type into
  (`type_here` after clicking the field).

## Patterns and their fixes

- **The form is embedded from another site** (Jotform, Tally, Typeform, Google Forms, Airtable, Fillout, HubSpot). Its
  fields are listed with a `frame`: use them like any other. If they aren't listed, take a screenshot and work it by
  point, or open the form's own URL, but only **before** you type anything into the page around it.
- **A rich-text editor** (Description, About, Long description) with a toolbar of buttons (Bold, Italic, Link): type
  into the editor itself (listed as "Rich text editor", or click into its white area and `type_here`), never into a
  toolbar button.
- **Uploads** (logo, icon, screenshots). Use `upload_file` on the field listed as role `file` (the page often hides
  the real one behind an "Add logo" or "Select image" area), or on that button. Never rely on the computer's file
  picker: if a click opens one, the result says which field to upload to. Pick the file that fits what the form asks
  (size, square, JPG / PNG); the kit has the logo as a 500×500 JPG and PNG too.
- **Checkboxes and radio buttons that won't click** (terms, "I agree", options): they are often hidden under their own
  label or a styled box. Click the label text, or the box in the screenshot.
- **Something covers the page** (a cookie banner, a newsletter pop-up, a chat widget, a modal): close it (Accept / ×
  / No thanks / Escape), then carry on.
- **A dropdown that isn't a real dropdown** (a styled list): click it to open, then click the option by its text or in
  the screenshot. Type to filter when it has a search box.
- **Tags or categories you type** (type, then press Enter or pick from the suggestions).
- **A multi-step form** (Next / Continue / step 2 of 4): fill each step, go on, and check for errors before the next.
- **Required fields that only appear later**: a Submit button that is hidden or disabled usually waits for a choice
  (a plan, a product, a checkbox). Pick the free option, then look again.
- **An error that contradicts what you see** ("Icon is required" while the icon preview shows it; "Required" on a
  field you filled): forms often leave up an error from a check that ran a moment too early. AlternativeTo does this:
  typing the Website loads that site's icon by itself, then shows "Application Icon is required" next to it. Trust what
  the page shows: if the preview has the image or the field has the value, don't upload or type it again. Press Submit,
  and judge only by the errors that appear after it. Uploading the same file over and over never clears such an error.
- **Validation errors after Submit** (red text, "This field is required", "Invalid URL"): read them, fix those fields,
  submit again. Expect this at least once.
- **A field asks for something you don't have**: use the kit, then the saved answers, then what the website itself
  says. Never invent a fact. Leave an optional field empty; a required one you truly can't fill is `needs_info`.

## Rules that save the whole attempt

- **Never leave a form you've started typing into** (no navigating away, no opening its pieces on their own page):
  what you typed is lost. Open other pages only before you start, or after you submit.
- **Don't repeat what failed.** If an action fails twice the same way, change approach: screenshot, click by point,
  close what covers it, scroll, use another element or the label.
- **Before reporting "failed", try at least three different ways** and say which ones in `tried`.
- **It's done when the site confirms it**: a thank-you or "pending review" page, a success message, a confirmation
  email, or the listing itself. A form that simply went quiet isn't confirmed: take a screenshot and check for errors.
- **Stay on task**: no extra pages (pricing, blog, Gmail) unless the form needs them (a code, a confirmation link).
