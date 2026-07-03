import { readFileSync } from 'node:fs'

const pkg = readFileSync('package.json', 'utf8')
const editor = readFileSync('apps/web/src/components/compose/RichTextEditor.vue', 'utf8')
const serverSanitizer = readFileSync('server/utils/html-sanitizer.ts', 'utf8')

assertIncludes(pkg, '"@tiptap/extension-text-align"', 'text align dependency')
assertIncludes(pkg, '"@tiptap/extension-text-style"', 'text style dependency')

assertIncludes(editor, "import TextAlign from '@tiptap/extension-text-align'", 'text align import')
assertIncludes(editor, "import { BackgroundColor, Color, FontSize, TextStyle } from '@tiptap/extension-text-style'", 'text style imports')
assertIncludes(editor, 'const fontSizeOptions = [', 'font size options')
assertIncludes(editor, 'const textColorOptions = [', 'text color palette')
assertIncludes(editor, 'const backgroundColorOptions = [', 'background color palette')
assertIncludes(editor, 'TextAlign.configure({', 'text align extension configured')
assertIncludes(editor, "types: ['heading', 'paragraph']", 'text align supports headings and paragraphs')
assertIncludes(editor, 'TextStyle,', 'text style extension enabled')
assertIncludes(editor, 'Color,', 'text color extension enabled')
assertIncludes(editor, 'BackgroundColor,', 'background color extension enabled')
assertIncludes(editor, 'FontSize,', 'font size extension enabled')

assertIncludes(editor, "function setTextAlign(value: 'left' | 'center' | 'right' | 'justify')", 'set text align helper')
assertIncludes(editor, 'function setFontSize(value: string)', 'set font size helper')
assertIncludes(editor, 'chain.setFontSize(value).run()', 'font size command')
assertIncludes(editor, 'chain.unsetFontSize().run()', 'unset font size command')
assertIncludes(editor, 'function setTextColor(value: string)', 'set text color helper')
assertIncludes(editor, 'setColor(value).run()', 'text color command')
assertIncludes(editor, 'unsetColor().run()', 'unset text color command')
assertIncludes(editor, 'function setTextBackground(value: string)', 'set background helper')
assertIncludes(editor, 'setBackgroundColor(value).run()', 'background color command')
assertIncludes(editor, 'unsetBackgroundColor().run()', 'unset background command')
assertIncludes(editor, "unsetAllMarks().unsetTextAlign().clearNodes().run()", 'clear formatting resets alignment')

assertIncludes(editor, '<AlignLeft class="h-4 w-4" />', 'left align button')
assertIncludes(editor, '<AlignCenter class="h-4 w-4" />', 'center align button')
assertIncludes(editor, '<AlignRight class="h-4 w-4" />', 'right align button')
assertIncludes(editor, '<AlignJustify class="h-4 w-4" />', 'justify align button')
assertIncludes(editor, 'aria-label="字号"', 'font size control')
assertIncludes(editor, 'v-for="color in textColorOptions"', 'text color swatches')
assertIncludes(editor, 'v-for="color in backgroundColorOptions"', 'background color swatches')

assertIncludes(editor, "'span',", 'paste sanitizer allows span')
assertIncludes(editor, 'const style = element.getAttribute', 'paste sanitizer reads inline style')
assertIncludes(editor, 'getSafeInlineStyle(tagName, style)', 'safe inline style filter')
assertIncludes(editor, "property === 'color' || property === 'background-color'", 'safe color properties')
assertIncludes(editor, "property === 'font-size'", 'safe font-size property')
assertIncludes(editor, "property === 'text-align'", 'safe text-align property')
assertIncludes(editor, 'function isSafeCssColor(value: string)', 'safe css color validator')
assertIncludes(editor, 'function isSafeFontSize(value: string)', 'safe font size validator')

assertIncludes(serverSanitizer, 'const styleAttributePattern =', 'server style attribute parser')
assertIncludes(serverSanitizer, 'sanitizeInlineStyle(unquote(rawValue), normalizedTagName)', 'server style sanitizer hook')
assertIncludes(serverSanitizer, 'function sanitizeInlineStyle(style: string, tagName: string)', 'server inline style sanitizer')
assertIncludes(serverSanitizer, "property === 'color' || property === 'background-color'", 'server safe color properties')
assertIncludes(serverSanitizer, "property === 'font-size'", 'server safe font-size property')
assertIncludes(serverSanitizer, "property === 'text-align'", 'server safe text-align property')
assertIncludes(serverSanitizer, 'function isSafeCssColor(value: string)', 'server safe css color validator')
assertIncludes(serverSanitizer, 'function isSafeFontSize(value: string)', 'server safe font size validator')

console.log('rich text toolbar verification ok')

function assertIncludes(source, expected, label) {
  if (!source.includes(expected)) {
    throw new Error(`missing ${label}: ${expected}`)
  }
}
