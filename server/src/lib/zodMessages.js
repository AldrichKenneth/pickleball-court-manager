// Plain-English messages for Zod's built-in errors, so a person filling in a form never sees
// "Invalid input: expected string, received undefined". A message written on a schema (for example
// z.string().min(3, 'At least 3 characters.')) always wins; these only fill the gaps.
import { z } from 'zod';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function friendlyMessage(issue) {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.input === undefined || issue.input === null) return 'This field is required.';
      if (issue.expected === 'int') return 'Enter a whole number.';
      if (issue.expected === 'number') return 'Enter a number.';
      if (issue.expected === 'string') return 'Enter text.';
      if (issue.expected === 'boolean') return 'Choose yes or no.';
      if (issue.expected === 'array') return 'Send a list.';
      return 'This value is not valid.';
    case 'too_small':
      if (issue.origin === 'string') return issue.minimum === 1 ? 'This field is required.' : `Use at least ${plural(Number(issue.minimum), 'character')}.`;
      if (issue.origin === 'array') return `Choose at least ${issue.minimum}.`;
      return `Must be ${issue.inclusive === false ? 'more than' : 'at least'} ${issue.minimum}.`;
    case 'too_big':
      if (issue.origin === 'string') return `Use at most ${plural(Number(issue.maximum), 'character')}.`;
      return `Must be ${issue.inclusive === false ? 'less than' : 'at most'} ${issue.maximum}.`;
    case 'invalid_format':
      if (issue.format === 'email') return 'Enter a valid email address.';
      if (issue.format === 'regex') return 'This is not in the right format.';
      return 'This is not in the right format.';
    case 'invalid_value':
      return 'Choose one of the listed options.';
    case 'unrecognized_keys':
      return `Unknown field: ${issue.keys.join(', ')}.`;
    default:
      return undefined; // keep Zod's own text
  }
}

z.config({ customError: friendlyMessage });
