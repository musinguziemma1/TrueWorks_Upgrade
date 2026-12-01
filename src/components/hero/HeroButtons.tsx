'use client';

import { motion } from 'framer-motion';
import { ArrowRight, Play } from 'lucide-react';
import { buttonHover, outlineButtonHover, glowEffect } from './animations';

interface HeroButtonsProps {
  onExploreClick?: () => void;
  onDemoClick?: () => void;
}

export default function HeroButtons({ onExploreClick, onDemoClick }: HeroButtonsProps) {
  return (
    <div className="flex flex-col sm:flex-row gap-4 items-start">
      {/* Primary CTA - Browse Templates */}
      <motion.button
        className="neu-gold group relative px-7 py-3.5 text-[#04101F] font-body font-bold text-base rounded-2xl overflow-hidden"
        variants={buttonHover}
        initial="rest"
        whileHover="hover"
        whileTap="tap"
        onClick={onExploreClick}
      >
        {/* Button glow effect */}
        <motion.div
          className="absolute inset-0 rounded-2xl"
          variants={glowEffect}
          initial="rest"
          whileHover="hover"
        />
        
        {/* Button content */}
        <div className="relative flex items-center gap-3">
          <span>Browse Templates</span>
          <motion.div
            className="overflow-hidden"
            whileHover={{ x: 4 }}
            transition={{ duration: 0.3 }}
          >
            <ArrowRight className="w-5 h-5" />
          </motion.div>
        </div>
        
        {/* Shine effect on hover */}
        <motion.div
          className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -skew-x-12"
          initial={{ x: '-100%' }}
          whileHover={{ x: '200%' }}
          transition={{ duration: 0.6 }}
        />
      </motion.button>

      {/* Secondary CTA - Get Free Template */}
      <motion.button
        className="neu-dark-raised-sm neu-press group relative px-7 py-3.5 border text-white font-body font-semibold text-base rounded-2xl overflow-hidden"
        variants={outlineButtonHover}
        initial="rest"
        whileHover="hover"
        whileTap="tap"
        onClick={onDemoClick}
      >
        <div className="relative flex items-center gap-3">
          <motion.div
            className="neu-dark-inset flex items-center justify-center w-6 h-6 rounded-full text-[#DAA520]"
            whileHover={{ scale: 1.1, backgroundColor: 'rgba(227, 188, 63, 0.2)' }}
            transition={{ duration: 0.3 }}
          >
            <Play className="w-3 h-3 fill-current" />
          </motion.div>
          <span>Get Free Template</span>
        </div>
        
        {/* Border glow on hover */}
        <motion.div
          className="absolute inset-0 rounded-2xl"
          initial={{ boxShadow: '0 0 0 rgba(227, 188, 63, 0)' }}
          whileHover={{ boxShadow: '0 0 20px rgba(227, 188, 63, 0.3)' }}
          transition={{ duration: 0.3 }}
        />
      </motion.button>
    </div>
  );
}