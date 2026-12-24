/** 单元格水平对齐方式 */
export type Align = 'left' | 'center' | 'right'

/** 表头单元格的 scope 属性；只在输入中存在时保留 */
export type Scope = 'row' | 'col' | 'rowgroup' | 'colgroup'

export interface TextNode {
  type: 'text'
  /** 文本，可包含换行符 */
  text: string
}

export interface FormulaNode {
  type: 'formula'
  /** LaTeX 源码 */
  latex: string
  /** 块级公式（独占一行） */
  display?: boolean
}

/** 单元格内容：有序的行内节点序列 */
export type InlineNode = TextNode | FormulaNode

export interface Cell {
  /** 表内唯一且稳定的 id，用作 Vue key 与选区定位 */
  id: string
  /** >= 1 */
  rowSpan: number
  /** >= 1 */
  colSpan: number
  /** 是否为表头单元格（输出为 th） */
  header: boolean
  scope?: Scope
  align?: Align
  content: InlineNode[]
}

export interface TableModel {
  rowCount: number
  colCount: number
  /** 锚点矩阵：cells[row][col] 为锚点在 (row, col) 的单元格，被合并覆盖的位置为 null */
  cells: (Cell | null)[][]
}

/** 网格坐标，从 0 开始 */
export interface Pos {
  row: number
  col: number
}

/** 带锚点坐标的单元格 */
export interface LocatedCell {
  cell: Cell
  row: number
  col: number
}

/** 单元格的覆盖范围，含端点 */
export interface Bounds {
  top: number
  left: number
  bottom: number
  right: number
}

/** 用网格坐标表示的矩形范围，含端点 */
export interface CellRange {
  startRow: number
  startCol: number
  endRow: number
  endCol: number
}
