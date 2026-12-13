# under-the-hood

**Ten minutes a day to understand how systems actually work, and to explain them out loud.**

**Try it:** https://under-the-hood-mu.vercel.app (installs to your home screen, works offline)

> 🚧 Early days. The first track (*What happens when you type a URL?*) is live; more are coming.

## Why

"What happens when you type a URL into the browser?"

It's one of the most common interview questions there is. Plenty of people who build software every day know the pieces (DNS, TCP, TLS, cookies) but freeze when asked to walk through them in order, explain each step plainly, and handle the follow-up: *"Okay, and what does TLS actually do?"*

AI can write a lot of code now. It can't sit the interview for you, and it can't make you understand the system you're shipping. That understanding, and being able to *say it*, is the skill this app trains.

## What it is

A free, open-source, phone-first drill app, in the spirit of Duolingo but for CS fundamentals.

- **Daily streaks** keep you coming back.
- **Spaced repetition** ([FSRS](https://github.com/open-spaced-repetition/ts-fsrs)) brings back what you got wrong more often, and what you know less often.
- **A concept graph**, not a flat deck: IP → DNS → ports → TCP → TLS → HTTP. Each concept unlocks after its prerequisites, so it all adds up to one connected picture.
- **Question styles built for explaining, not memorizing:**
  - **Put it in order:** arrange the steps of a flow (e.g. the full URL journey)
  - **Teach it back:** explain it like you're talking to a 12-year-old, then check your answer against the key points
  - **Follow-up chains:** one answer leads to the interviewer's next question
  - **Multiple choice:** quick warm-ups
  - **Code snippets:** predict the output or spot the bug

### How "teach it back" is graded

1. A rubric matcher highlights which key points your explanation hit or missed.
2. You confirm or correct it with one tap. You're the final judge.
3. *(Planned, optional)* AI feedback that asks the follow-up an interviewer would ask about what you missed. Bring your own key; nothing is required.

## Topics

| Track | Status |
|---|---|
| What happens when you type a URL (IP, DNS, ports, TCP vs UDP, TLS/HTTPS, HTTP) | 🔨 building |
| Web & auth: cookies, sessions, tokens, OAuth/SSO, CORS | planned |
| Concurrency: threads, race conditions, locks | planned |
| Databases: SQL vs NoSQL, indexes, transactions | planned |
| Security basics | planned |
| System design: caching, load balancing, queues | planned |
| DevOps & cloud: containers, CI/CD, infrastructure as code | planned |

New topics come from a **gap log**: every time you blank on something in an interview, at work or in class, it becomes the next lesson.

## Content is just files

Every concept is a plain text file in `content/` with its prerequisites, key points and questions. Adding a topic is a pull request, not a code change. Accuracy matters more than volume: each concept cites its sources.

## Stack

Vite + React + TypeScript + Tailwind, shipped as an installable PWA. Add it to your home screen; no app store needed. Progress stays on your device.

## Credits

The URL track draws on the excellent [alex/what-happens-when](https://github.com/alex/what-happens-when) (CC0).

## License

[MIT](LICENSE)
