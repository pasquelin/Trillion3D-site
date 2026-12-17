import ts from 'typescript'
import { ENGINE_ERROR_CODES, ENGINE_ERROR_MEANINGS } from './errorCodeMeanings.ts'

/** What the TSDoc of one symbol says: its text, `@param` lines, `@returns`, `@defaultValue` and
 *  `@example`. */
export interface SymbolDoc {
  text: string
  params: Map<string, string>
  returns?: string
  defaultValue?: string
  example?: string
  /** `@errorCodes`: each code the engine's error may carry, with what it means. */
  codes?: [string, string][]
}

const aliased = (symbol: ts.Symbol, checker: ts.TypeChecker) =>
  symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol

/**
 * The symbols a member may read its documentation from: itself, then the declaration a shorthand
 * (`{ box }`) or an identifier initializer (`{ box: makeBox }`) names — a family member is most
 * often documented where its function is written, not in the family object.
 */
function sources(symbol: ts.Symbol, checker: ts.TypeChecker): ts.Symbol[] {
  const found = [symbol]
  const declaration = symbol.valueDeclaration
  if (declaration && ts.isShorthandPropertyAssignment(declaration)) {
    const value = checker.getShorthandAssignmentValueSymbol(declaration)
    if (value) found.push(aliased(value, checker))
  } else if (
    declaration &&
    ts.isPropertyAssignment(declaration) &&
    (ts.isIdentifier(declaration.initializer) ||
      ts.isPropertyAccessExpression(declaration.initializer))
  ) {
    const value = checker.getSymbolAtLocation(declaration.initializer)
    if (value) found.push(aliased(value, checker))
  }
  return found
}

function tagText(tag: ts.JSDocTagInfo): string {
  return ts.displayPartsToString(tag.text).trim()
}

function parameterOf(tag: ts.JSDocTagInfo): [string, string] | null {
  const name = tag.text?.find((part) => part.kind === 'parameterName')?.text
  if (!name) return null
  const rest = (tag.text ?? [])
    .filter((part) => part.kind !== 'parameterName')
    .map((part) => part.text)
    .join('')
    .replace(/^\s*-?\s*/, '')
    .trim()
  return [name, rest]
}

/**
 * A member with no comment of its own — built from a list of keys (`{ [Name in Curve]: Name }`),
 * or written on one line with its siblings — is documented by its owner's
 * `@property <name> - <text>` line.
 */
function ownerLine(symbol: ts.Symbol, owner: ts.Symbol, checker: ts.TypeChecker): string {
  const prefix = `${symbol.name} - `
  const line = owner
    .getJsDocTags(checker)
    .filter((tag) => tag.name === 'property')
    .map(tagText)
    .find((text) => text.startsWith(prefix))
  return line ? line.slice(prefix.length).trim() : ''
}

/**
 * What a member says where the engine's type leaves it no comment of its own — built from another
 * (an intersection with an `Omit`), or a field of a small record the type's own comment describes
 * whole: `Owner.member`, the words of the engine's comment on the field or the type.
 */
const WRITTEN_MEMBERS: Readonly<Record<string, string>> = {
  'GrassBladeDefaults.blades':
    'Every field of the blades the GPU draws at its default, but `heightLayer`, which has none: their shape, their colours and how they take the light.',
  'GrassBladesChanges.blades':
    'The blades the GPU draws, changed one of their fields at a time: a field left out keeps its value, one given as `undefined` goes back to its default.',
  'PusherOptions.radius':
    "The pusher's radius, in the world's metres, required: above 0 and at most `MAX_PUSHER_RADIUS` (8 m), else refused by name (`INVALID_GRASS`).",
  'StandIn.seat':
    "The mesh's seat as it stands now, `undefined` while it holds none: a seat a move replaces is never kept.",
  'StandInSeat.batch':
    'The batch the mesh sits in: its placement rows, `null` or left out while it has none.',
  'StandInSeat.row':
    "The row the mesh holds in its batch's placement rows, below 0 while it holds none.",
}

/** The `@param` lines of `source`, by parameter name. */
function paramsOf(source: ts.Symbol, checker: ts.TypeChecker): [string, string][] {
  return source
    .getJsDocTags(checker)
    .filter((tag) => tag.name === 'param')
    .map(parameterOf)
    .filter((pair): pair is [string, string] => pair !== null && pair[1] !== '')
}

/**
 * The documentation of `symbol`, read from the first of its sources that carries any; its
 * parameters from every source, the nearest first (a family member names what the function
 * it points at does not).
 */
export function readDoc(symbol: ts.Symbol, checker: ts.TypeChecker, owner?: ts.Symbol): SymbolDoc {
  const found = sources(symbol, checker)
  const params = new Map(found.flatMap((source) => paramsOf(source, checker)).reverse())
  const tags = found.flatMap((source) => source.getJsDocTags(checker))
  const tag = (name: string) => {
    const match = tags.find((candidate) => candidate.name === name)
    return match && tagText(match)
  }
  const codes = tags.some((candidate) => candidate.name === 'errorCodes')
    ? ENGINE_ERROR_CODES.flatMap((names) =>
        names.map((code): [string, string] => [
          code,
          ENGINE_ERROR_MEANINGS[code] ?? ENGINE_ERROR_MEANINGS[names[0]],
        ]),
      )
    : []
  const text = found
    .map((source) => ts.displayPartsToString(source.getDocumentationComment(checker)).trim())
    .find(Boolean)
  return {
    text:
      text?.replace(/\s*\n\s*/g, ' ') ??
      (owner
        ? (WRITTEN_MEMBERS[`${owner.name}.${symbol.name}`] ?? ownerLine(symbol, owner, checker))
        : ''),
    params,
    ...(codes.length ? { codes } : {}),
    returns: tag('returns'),
    defaultValue: tag('defaultValue'),
    example: tag('example')
      ?.replace(/^```\w*\n?|\n?```$/g, '')
      .trim(),
  }
}
