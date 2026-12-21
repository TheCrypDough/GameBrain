// Four 8 × 8 layouts derived from the tag36h11 definition (IDs 0–3).
// https://github.com/AprilRobotics/apriltag/blob/master/tag36h11.c
// Source blob 94acacaaa473d5b1bc530dee625eb7ea388f4928
export const license=`Copyright (C) 2013-2016, The Regents of The University of Michigan.
All rights reserved.
This software was developed in the APRIL Robotics Lab under the
direction of Edwin Olson, ebolson@umich.edu. This software may be
available under alternative licensing terms; contact the address above.
Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:
1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
The views and conclusions contained in the software and documentation are those
of the authors and should not be interpreted as representing official policies,
either expressed or implied, of the Regents of The University of Michigan.`;
export const patterns=[
  '0000000001101010001110100011000001010000001011000000100000000000',
  '0000000001101100001011100111100000110000010110100001001000000000',
  '0000000001101110001001000100000000010010000010000001110000000000',
  '0000000001110010000011100100111001010010011001000011000000000000'
];

// These are oversized practice targets. Distances are between centres.
// Keep both ends of the independent span inside the overlap of the side views.
const sites=[[-1.65,10.3],[1.65,10.3],[-1.5,8.5],[1.5,8.5]];
export const practiceCards=sites.map(([east,north],i)=>({east,north,size:.8,pattern:patterns[i]}));
