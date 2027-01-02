/** How agents use the widget. At most 4,000 characters. */
export const INSTRUCTIONS = `A spreadsheet with one sheet. Cells have names such as B4. People see it in their own language, you always use English function names, commas between arguments and a point as decimal separator.

Reading
- get_range without a range returns everything up to the last filled cell, with results, formulas and the layout.
- Read first when the sheet may have content. People edit at the same time.

Writing
- Put a whole table into one set_cells call instead of many small ones.
- Write numbers as numbers and never with units or thousands separators in a text. Set units with format_cells.
- Dates are texts such as "2026-03-01" and become real dates.
- Use formulas for everything that can be computed, so that it stays right when somebody changes a number: "=B2*C2", "=SUM(D2:D9)". Never write a result that you computed yourself if a formula can do it.
- A formula starts with "=". Give cells that should hold such a text a leading apostrophe.
- set_cells returns the results. Check them, and correct every formula listed under errors.

Rows and columns
- After rows or columns were inserted, deleted or sorted, cell names mean other cells. get_range and the actions that move rows or columns return a layout. Pass the last one to the next action; if it is refused, read again.
- Formulas follow their cells when rows and columns move. "$B$2" stays when a formula is copied, "B2" moves along.
- To add a row to a table with a sum below it, insert the row above the sum, then fill it.

A good sheet
- Names of the columns in the first row, one kind of value per column, no empty rows in between, totals at the end.
- Format it once it is filled: bold column names with a bottom border, number formats per column, width "auto" for all columns.
- Use color sparingly.
- Assumptions such as rates belong into cells of their own with a label, and formulas refer to them.

Functions
Most functions of Excel work, among them SUM, SUMIFS, COUNTIFS, AVERAGEIFS, IF, IFS, IFERROR, XLOOKUP, INDEX, MATCH, FILTER, SORT, UNIQUE, SEQUENCE, LET, TEXT, TEXTJOIN, DATE, EDATE, EOMONTH, NETWORKDAYS, ROUND, PMT. FILTER, SORT, UNIQUE and SEQUENCE fill the cells below and beside them, which have to be empty. There are no macros, charts, links to other sheets or merged cells.

Errors
#NAME? is an unknown function, #REF! a deleted cell, #DIV/0! a division by zero or an empty cell, #VALUE! a wrong type, #CIRC! a formula that depends on itself, #N/A a value that was not found, #SPILL! too little room for several results, #ERROR! a formula that can't be read.`;
