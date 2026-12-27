# Changelog

## 0.3.0

**Breaking: a value is kept whole.** Of an object, only the fields that differ from the default were
kept before.

- `read` gives back exactly what was written. A field the default has, removed from the value, came
  back before, and a value of another shape than the default got the default's fields mixed in.
- An object with one field changed no longer follows its default in the others. What should follow
  its default on its own is a key of its own.
- `export`, and `kept` in a change, hold the whole value too.
- What storage or an import holds is checked for its kind only (an object, a list or a single
  value), no longer field by field.

**Upgrading:** give every setting whose default is an object with fields a new key. What
earlier versions kept or exported of one is only its changed fields, and 0.3.0 takes them for the
whole value, the others missing. Lists, single values, and settings that default to `null` or `{}` carry over as they are.

## 0.2.0

- New: `useCanUndo` and `useCanRedo`, and `subscribeUndo`, which hears when what `undo` or `redo`
  would do changes, even where no value did.
- Faster with many settings: a scope's keys are no longer looked for among all of them, and a scope
  is read again only after a change in it.
- README: which hook or function to read with, and how wide a path.

## 0.1.0

The first release.
