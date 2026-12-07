# Agenda-Board

## Git workflow

Work lands on `main`. Develop on whatever working branch a session is
given, then merge that branch into `main` and push `main` — don't leave
finished work sitting on a side branch waiting for a pull request.

## Adding music links

`music.txt` is the background-music pool the boards draw from at random
and embed. Never append a link straight to it. Run the checker, which
cleans, de-duplicates and actually plays each link in a real browser:

```sh
node tools/check-music.mjs --add "<url>" ["<url>" ...]
```

It only appends links that pass. A link has to be a canonical
`https://www.youtube.com/watch?v=<id>` with no tracking or timestamp
params, not already in the list, longer than 30 seconds, and — the part
only a browser can tell you — actually playable **in an embed**. A video
can be public and still refuse to embed, and that failure is invisible
until it is a dead black box on the projector in front of a class.

`node tools/check-music.mjs` on its own re-checks the whole file;
`--fix` drops duplicates and rewrites it.
