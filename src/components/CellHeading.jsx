import { useEffect, useState } from 'react';
import PropTypes from '../utils/propTypes';
import { prefersReducedMotion, useSeen } from '../scrollMotion';

const RUN_MS = 900; // matches cell-type in index.css

// Section heading styled as a notebook cell: an "In [n]:" prompt with the code that
// "runs" the section, followed by the title as its output. When it scrolls into view the
// code types itself, the prompt shows In [*] while it runs, and then the title appears.
const CellHeading = ({ n, code, children }) => {
    const [ref, seen] = useSeen();
    const [running, setRunning] = useState(false);

    useEffect(() => {
        if (!seen || prefersReducedMotion()) return undefined;
        setRunning(true);
        const id = setTimeout(() => setRunning(false), RUN_MS);
        return () => clearTimeout(id);
    }, [seen]);

    return (
        <div
            ref={ref}
            className={`cell ${seen ? 'cell-run' : ''} relative z-20 mt-12 mb-10 sm:mt-16 sm:mb-12 max-w-3xl grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 items-start`}
        >
            <span className="font-mono text-sm text-lab-blue pt-2 whitespace-nowrap">In [{running ? '*' : n}]:</span>
            <code className="font-mono text-sm sm:text-base bg-lab-cell border border-lab-line rounded px-3 py-2 overflow-x-auto whitespace-nowrap text-lab-ink">
                <span className="cell-code">{code}</span>
            </code>
            <span className="cell-out font-mono text-sm text-lab-out pt-3 whitespace-nowrap">Out[{n}]:</span>
            <h2 className="cell-out text-4xl sm:text-5xl font-bold tracking-tight text-lab-ink">{children}</h2>
        </div>
    );
};

CellHeading.propTypes = {
    n: PropTypes.number.isRequired,
    code: PropTypes.node.isRequired,
    children: PropTypes.node.isRequired,
};

export default CellHeading;
