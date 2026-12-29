import CellHeading from './CellHeading';
import ConvPhoto from './ConvPhoto';
import sedonaPhoto from '../assets/Sedona2025.png';
import { motion } from 'framer-motion';
import { FiMapPin } from 'react-icons/fi';


const ABOUT_TEXT = [
    "Welcome to Snapshots.Me! I’m Ajun, a data scientist and agentic AI practitioner based out of Waterloo. This is my personal space to share my professional journey, projects, and a bit of who I am.",
    "I build and deploy AI agents — systems that plan, reason, and take action autonomously to complete complex tasks. From orchestrating multi-step data pipelines to integrating LLM-powered tools into real workflows, I’m comfortable working at the intersection of AI engineering and data science.",
    "Whether you’re a potential employer, a fellow AI enthusiast, or just curious — I hope you find something that resonates. Feel free to reach out!"
];

const About = () => {
    return (
        <div className="border-b border-lab-line pb-4">
            <CellHeading n={2} code={<>me.about()</>}>About Me</CellHeading>
            <div className="flex flex-wrap lg:flex-nowrap gap-y-10">
                <div className="w-full lg:w-1/2 lg:px-8">
                    {/* The data points from the hero land here (see DataPoints.jsx), so the frame itself stays still */}
                    <figure>
                        <ConvPhoto src={sedonaPhoto} width="680" height="896" alt="Ajun standing in a creek among red rocks in Sedona" className="w-full h-auto rounded-sm">
                            <figcaption className="relative mt-3 font-mono text-sm text-lab-muted flex items-center gap-1.5"><span className="text-lab-blue">fig. 1</span> ·<FiMapPin /> May 2025 · Sedona</figcaption>
                        </ConvPhoto>
                    </figure>
                </div>
                <div className="w-full lg:w-1/2 flex items-center">
                    <div className="flex justify-center lg:justify-end">
                        <div className="relative z-20 my-2 max-w-xl px-4 text-lg sm:text-xl leading-relaxed text-lab-ink">
                            {ABOUT_TEXT.map((paragraph, index) => (
                            <motion.p
                                key={index}
                                initial={{ opacity: 0, y: 28 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true, amount: 0.3 }}
                                transition={{ duration: 0.8, delay: index * 0.12, ease: [0.16, 1, 0.3, 1] }}
                                className="mb-9"
                            >
                                {paragraph}
                            </motion.p>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default About;

