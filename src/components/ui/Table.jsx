import React from 'react';

export const Table = ({ columns, data, className = '' }) => {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200 bg-[#F5F7FB]/80">
            {columns.map((col, idx) => (
              <th
                key={idx}
                className="py-3 px-4 text-[11px] font-bold text-[#64748B] uppercase tracking-wider whitespace-nowrap"
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.map((row, rowIdx) => (
            <tr key={row?.id ?? rowIdx} className="hover:bg-[#F5F7FB]/70 transition-colors">
              {columns.map((col, colIdx) => (
                <td key={colIdx} className="py-3.5 px-4 text-sm text-[#172033]">
                  {col.cell ? col.cell(row) : row[col.accessorKey]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
