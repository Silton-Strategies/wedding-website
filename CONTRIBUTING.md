# Contributing

Thank you for wanting to make this kit better. Most people who use it are planning a family event, not writing software, so the most helpful changes make it clearer, kinder or safer for them. You don't have to be a programmer to help. A note about a confusing step is just as welcome as a code change.

## Suggest a change or report a problem

Open an issue on the kit's own GitHub page, [brit-mitzvah-website](https://github.com/Silton-Strategies/brit-mitzvah-website) or [wedding-website](https://github.com/Silton-Strategies/wedding-website), not on your own copy. Select the **Issues** tab, then **New issue**. Say what you were trying to do, what you expected, and what happened instead. A screenshot helps, as long as it shows no real guest's details.

If you found a security problem, please don't open a public issue. Follow [SECURITY.md](SECURITY.md) instead.

## Send a pull request

A pull request is a proposed change that the maintainers can look at and accept.

1. Fork the kit's repository on GitHub, or ask your AI assistant to do it for you. A fork is your own copy that can send changes back.
2. Make your change on a new branch.
3. Run the checks below.
4. Open a pull request. Say what you changed and why, in plain words.

Small, focused changes are easiest to review. If you're planning something big, open an issue first so we can talk it over.

**Paste this to your AI assistant:**

```text
I'd like to suggest a change to an open source event website kit.
The change: (describe it)
Please read AGENTS.md and CONTRIBUTING.md, make the change on a new branch
in my fork, run npm run build and npm run check, and draft a pull request
description in plain words. Show me the draft before you open it.
```

## Keep it private, always

This kit exists to keep guests' details safe, so contributions follow the same rules as everyone's own site.

- **No real guest data, ever.** No real names, emails, phone numbers or home addresses in code, docs, tests, screenshots, issues, commit messages or pull requests.
- **Use made-up examples.** Use `example.com` for email addresses and phone numbers from 555-0100 to 555-0199. These are set aside for examples and never reach a real person. In `content`, `src`, `public` and `event.config.ts`, the privacy check flags anything else.
- **Every page stays behind the sign-in.** Don't add public pages or put files in `public/` other than fonts, styles and ornaments.
- **Keep text readable.** Color pairs must meet WCAG AA contrast: at least 4.5 to 1 for normal text, and 3 to 1 for large titles, field borders and focus rings.

## Run the checks

```sh
npm install
npm run build
npm run check
```

`npm run build` catches mistakes in the event settings and pages. Run `npm run check` after it, because it reads the built site. It makes sure nothing private would be served as a public file, no contact details slipped into the code, photos are small enough, and every theme's colors are easy to read. The same build and checks run on GitHub on every push and pull request.

To try the site on your computer, copy `.dev.vars.example` to `.dev.vars`, put made-up passwords in it, and run `npm run dev`. Set `DEMO_MODE="true"` in `.dev.vars` to fill it with made-up guests.

## Writing style

Docs and messages on the site are written for people who aren't technical. Use plain words, short sentences and US spelling. Explain any technical term in one line the first time it appears. Describe how things work now, not how they used to work.

## License

This kit is MIT licensed. By sending a contribution, you agree that it's shared under the same [MIT License](LICENSE).
