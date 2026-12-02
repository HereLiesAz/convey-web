# Kinetic-typography lexicon data

`verb-data.txt` (~1.5MB) and `noun-data.txt` (~10MB) are generated, plain-text data files —
**do not hand-edit them**. They are the same newline-delimited, tab-separated, `##SECTION`-
marked blob format `convey`'s own `internal/ConveyVerbData.kt`/`internal/ConveyNounData.kt`
use internally (see that repo's `AGENTS.md`), just not chunked into ≤40,000-character string
literals — that constraint is specific to the JVM class file format's per-constant limit and
doesn't apply here, so each file ships as one plain text asset instead.

Regenerate them with:

~~~
node scripts/generate-lexicon-data.mjs --wordnet <dir> --verbnet <dir>
~~~

`<dir>` must contain the unzipped raw corpora:
- Princeton WordNet 3.0: `index.verb`, `data.verb`, `verb.exc`, `index.noun`, `data.noun`,
  `noun.exc`, `index.sense` — from
  `https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip`
  (mirrors `https://wordnetcode.princeton.edu/3.0/WordNet-3.0.tar.gz`).
- VerbNet 3.3's class XML corpus — from
  `https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/verbnet3.zip`
  (mirrors `https://verbs.colorado.edu/verbnet/`).

See `../../../THIRD_PARTY_NOTICES.md` for both corpora's license terms — this is the
redistribution-sensitive asset in this package.

## Blob format

`##SYN` / `##LEM` / `##EXC` (both files), plus `##REF` (verb data only, VerbNet has no noun
equivalent):

- **verb `##SYN`**: `offset\tdomainIndex\tgloss` — `domainIndex` is 0–14 into
  `Body, Change, Cognition, Communication, Competition, Consumption, Contact, Creation,
  Emotion, Motion, Perception, Possession, Social, Stative, Weather` (WordNet's own verb
  lexicographer-file numbers 29–43, in that order).
- **noun `##SYN`**: `offset\tdomainCode\tanimate(0/1)\tmass(0/1)\tgloss` — `domainCode` is
  WordNet's raw lexicographer-file number, parsed but not read by `noun.ts`'s classification
  logic (kept for format symmetry with the verb pipeline, same as the Kotlin original).
- **`##LEM`**: `lemma\toffset,offset,...` — sense-frequency-ordered (index 0 = primary sense),
  taken directly from `index.verb`/`index.noun`'s own offset ordering.
- **`##EXC`**: `inflected\tbase` — irregular forms from `verb.exc`/`noun.exc`.
- **`##REF`** (verb only): `offset\trefinementCode` — `refinementCode` is 0–8 into
  `PurePath, MannerAgent, SubtleBody, StateMetaphor, Contact, Punctual, Scalar, Emotion,
  Perception`. One entry per WordNet sense a VerbNet class's members resolve to (via
  `index.sense`), never per lemma.

Both index orders **must** match `verb.ts`'s `VERB_DOMAINS`/`REFINEMENT_BY_CODE` arrays and
`generate-lexicon-data.mjs`'s own `VERB_DOMAINS`/`REFINEMENTS` arrays exactly — they're decoded
positionally.

## Pipeline rules

`scripts/lexicon-pipeline.mjs` holds the logic (the CLI and the parity check share it).

- **Records only.** WordNet data and index files open with an indented licence header; every
  reader drops lines that start with whitespace. Earlier output kept them as an empty-offset
  synset and an empty lemma.
- **Refinement by Levin chapter.** A VerbNet class or subclass is refined when its numeric id
  part matches an entry of `LEVIN_REFINEMENTS` (for example `51.3` claims `roll-51.3.1` and
  `run-51.3.2-1`, not `51.30`). A class no chapter claims falls back to predicates, first match
  wins: `degradation_material_integrity`, `emotional_state`, `perceive`, then `contact` with
  `exert_force`. A subclass inherits its ancestors' predicates and contributes only its own members.
- **Override order.** When several classes claim one WordNet sense, the class whose id sorts
  last by UTF-16 code unit wins. The rule is arbitrary but fixed (filesystem order is never
  consulted) and was chosen because it reproduces the most of the sibling library's data.

## Parity with `convey`

`convey`'s generator script (`codegen.py`) is not checked into that repository, only its
output, so this pipeline is a reconstruction from the prose in its docs and the raw corpus
formats. It is compared against the sibling's compiled blobs instead of being asserted equal:

~~~
node scripts/lexicon-parity.mjs [--kotlin <dir>] [--json] [--update-known]
~~~

The default `--kotlin` directory is the sibling checkout at `../convey/convey/src/commonMain/
kotlin/compose/conveyance/internal`. The script exits 1 when the diff stops matching the reviewed
list in `test/fixtures/kotlin-parity-known.json`; `--update-known` rewrites that list after review.
`test/kinetic-lexicon-parity.test.ts` runs the same comparison when the sibling checkout is
present.

Measured against the sibling's blobs (WordNet 3.0, VerbNet 3.3):

| Measure | Result |
| --- | --- |
| Verb synset domains, lemma sense order, irregular-form exceptions | identical |
| Noun animacy and countability (82,115 synsets), noun lemmas | identical |
| Verb refinements | sibling 1502, web 1504; 1494 identical, 8 differ in class, 0 only in the sibling, 2 only here |
| Verb primary-sense class differs | 22 of 11,529 lemmas |

The 8 senses that differ (WordNet offset, class here, class in the sibling) are 1820302
(Emotion, Perception), 1593937 (Punctual, Contact), 75021 (Emotion, Scalar), 309310 (Punctual,
Scalar), 1884974 (SubtleBody, Scalar), 1559055 (Punctual, Contact), 322151 (StateMetaphor,
Scalar) and 2075462 (PurePath, MannerAgent). The 2 refined only here are 409643 and 410406
(both Scalar). The fixture pins all of them; nothing has established which side is right for
any individual sense, because the sibling's own rule table is unavailable. Treat a specific
verb's refinement as a close, measured approximation of the sibling's, not a byte-for-byte match.

Documented examples the output was checked against: `breathe` is `Body` in WordNet and becomes
`SubtleBody` through `breathe-40.1.2`; `run` resolves to `MannerAgent` through `run-51.3`;
`person.n.01` and `animal.n.01` (offsets `00007846` and `00015388`) are the animacy roots; the
primary sense of `water` is a `Mass` noun (`noun.substance`).
