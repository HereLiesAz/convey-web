#!/usr/bin/env node
// Regenerates src/kinetic/data/verb-data.txt and noun-data.txt from raw Princeton WordNet 3.0
// and VerbNet 3.3 corpora. The algorithm lives in lexicon-pipeline.mjs; src/kinetic/data/
// README.md documents the rules and how this output compares with the sibling `convey`
// library's compiled data (checked by scripts/lexicon-parity.mjs and test/kinetic-parity).
//
// Usage:
//   node scripts/generate-lexicon-data.mjs --wordnet <dir> --verbnet <dir> [--out <dir>]
//
// <dir>/wordnet holds index.verb, data.verb, verb.exc, index.noun, data.noun, noun.exc and
// index.sense (WordNet 3.0's own layout, unzipped); <dir>/verbnet3 holds the VerbNet 3.3 class
// XML files. Both unzip from the NLTK data mirrors:
//   https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip
//   https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/verbnet3.zip
// `--out` defaults to src/kinetic/data/.

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateNounData, generateVerbData } from './lexicon-pipeline.mjs'

function parseArgs() {
  const args = process.argv.slice(2)
  const out = {}
  for (let i = 0; i < args.length; i += 2) out[args[i].replace(/^--/, '')] = args[i + 1]
  if (!out.wordnet || !out.verbnet) {
    console.error('Usage: node generate-lexicon-data.mjs --wordnet <dir> --verbnet <dir> [--out <dir>]')
    process.exit(1)
  }
  out.out ??= fileURLToPath(new URL('../src/kinetic/data/', import.meta.url))
  return out
}

const { wordnet, verbnet, out } = parseArgs()

console.log('Generating verb data...')
const verb = generateVerbData(wordnet, verbnet)
writeFileSync(join(out, 'verb-data.txt'), verb.blob, 'utf8')
console.log(`  ${verb.synsetCount} synsets, ${verb.lemmaCount} lemmas, ${verb.refCount} VerbNet refinements`)

console.log('Generating noun data...')
const noun = generateNounData(wordnet)
writeFileSync(join(out, 'noun-data.txt'), noun.blob, 'utf8')
console.log(`  ${noun.synsetCount} synsets, ${noun.lemmaCount} lemmas`)
