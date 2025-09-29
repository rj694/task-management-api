const path = require('path');

/**
 * Webpack configuration for bundling TypeScript k6 load tests
 * Creates separate bundles for each test scenario
 */
module.exports = {
  mode: 'production',
  entry: {
    'auth': './src/scenarios/auth.ts',
    'projects': './src/scenarios/projects.ts', 
    'tasks': './src/scenarios/tasks.ts',
    'websockets': './src/scenarios/websockets.ts',
    'mixed-workload': './src/scenarios/mixed-workload.ts',
  },
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].js',
    libraryTarget: 'commonjs',
    clean: true,
  },
  resolve: {
    extensions: ['.ts', '.js'],
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@utils': path.resolve(__dirname, 'src/utils'),
      '@scenarios': path.resolve(__dirname, 'src/scenarios'),
      '@types': path.resolve(__dirname, 'src/types'),
    },
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: [
          {
            loader: 'ts-loader',
            options: {
              transpileOnly: true,
            },
          },
        ],
        exclude: /node_modules/,
      },
    ],
  },
  target: 'node',
  externals: [
    // k6 modules should be external
    /^k6(\/.*)?/,
  ],
  optimization: {
    minimize: false, // Don't minify for better debugging
  },
  stats: {
    colors: true,
    modules: false,
    chunks: false,
    chunkModules: false,
  },
};