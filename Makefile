# Task Management API Makefile
# Common development commands

.PHONY: help dev test test-cov test-watch test-e2e build clean db-reset db-migrate docker-up docker-down docker-clean seed lint typecheck format install postman docs

# Default target - show help
help:
	@echo "Task Management API - Available Commands:"
	@echo ""
	@echo "Development:"
	@echo "  make dev           - Start development server with hot reload"
	@echo "  make build         - Build for production"
	@echo "  make clean         - Clean build artifacts and node_modules"
	@echo "  make install       - Install dependencies"
	@echo ""
	@echo "Testing:"
	@echo "  make test          - Run all unit tests"
	@echo "  make test-cov      - Run tests with coverage report"
	@echo "  make test-watch    - Run tests in watch mode"
	@echo "  make test-e2e      - Run end-to-end tests"
	@echo ""
	@echo "Database:"
	@echo "  make db-reset      - Reset database and run migrations"
	@echo "  make db-migrate    - Run database migrations"
	@echo "  make db-generate   - Generate Prisma client"
	@echo "  make db-studio     - Open Prisma Studio"
	@echo "  make seed          - Seed database with sample data"
	@echo ""
	@echo "Docker:"
	@echo "  make docker-up     - Start Docker services (PostgreSQL, Redis)"
	@echo "  make docker-down   - Stop Docker services"
	@echo "  make docker-clean  - Stop and remove Docker volumes"
	@echo "  make docker-logs   - View Docker logs"
	@echo ""
	@echo "Code Quality:"
	@echo "  make lint          - Run ESLint and fix issues"
	@echo "  make typecheck     - Run TypeScript type checking"
	@echo "  make format        - Format code with Prettier"
	@echo ""
	@echo "Documentation:"
	@echo "  make postman       - Generate Postman collection from OpenAPI spec"
	@echo "  make docs          - Generate all documentation files"
	@echo ""
	@echo "Quick Setup:"
	@echo "  make setup         - Full setup (install, docker, migrate, seed)"
	@echo "  make reset         - Reset everything (clean, setup)"

# Development server
dev:
	@echo "Starting development server..."
	npm run start:dev

# Build for production
build:
	@echo "Building for production..."
	npm run build

# Clean build artifacts
clean:
	@echo "Cleaning build artifacts..."
	rm -rf dist coverage node_modules
	@echo "Clean complete!"

# Install dependencies
install:
	@echo "Installing dependencies..."
	npm ci
	@echo "Generating Prisma client..."
	npx prisma generate

# Run all tests
test:
	@echo "Running unit tests..."
	npm run test

# Run tests with coverage
test-cov:
	@echo "Running tests with coverage..."
	npm run test:cov
	@echo "Coverage report available at: coverage/lcov-report/index.html"

# Run tests in watch mode
test-watch:
	@echo "Running tests in watch mode..."
	npm run test:watch

# Run E2E tests
test-e2e:
	@echo "Running E2E tests..."
	npm run test:e2e

# Reset database
db-reset:
	@echo "Resetting database..."
	npm run db:reset

# Run migrations
db-migrate:
	@echo "Running database migrations..."
	npm run db:migrate

# Generate Prisma client
db-generate:
	@echo "Generating Prisma client..."
	npm run db:generate

# Open Prisma Studio
db-studio:
	@echo "Opening Prisma Studio..."
	npm run db:studio

# Seed database
seed:
	@echo "Seeding database..."
	npm run seed

# Start Docker services
docker-up:
	@echo "Starting Docker services..."
	docker-compose up -d
	@echo "Waiting for services to be ready..."
	@sleep 5
	@echo "Docker services started!"
	@echo "PostgreSQL: localhost:5434"
	@echo "Redis: localhost:6379"

# Stop Docker services
docker-down:
	@echo "Stopping Docker services..."
	docker-compose down

# Clean Docker volumes
docker-clean:
	@echo "Cleaning Docker volumes..."
	docker-compose down -v --remove-orphans
	@echo "Docker volumes cleaned!"

# View Docker logs
docker-logs:
	docker-compose logs -f

# Run linter
lint:
	@echo "Running ESLint..."
	npm run lint

# Check for linting errors without fixing
lint-check:
	@echo "Checking for linting errors..."
	npm run lint:check

# Run TypeScript type checking
typecheck:
	@echo "Running TypeScript type checking..."
	npm run typecheck

# Format code
format:
	@echo "Formatting code with Prettier..."
	npm run format

# Full setup
setup: install docker-up
	@echo "Waiting for database to be ready..."
	@sleep 5
	@echo "Running database migrations..."
	@make db-migrate
	@echo "Seeding database..."
	@make seed
	@echo ""
	@echo "✅ Setup complete!"
	@echo ""
	@echo "You can now run:"
	@echo "  make dev - to start the development server"
	@echo "  make test - to run tests"
	@echo ""

# Reset everything
reset: docker-clean clean setup
	@echo "Reset complete!"

# Check project health
check: typecheck lint-check test
	@echo ""
	@echo "✅ All checks passed!"

# Create a new migration
migration-create:
	@read -p "Enter migration name: " name; \
	npx prisma migrate dev --name $$name

# Show running services
status:
	@echo "Service Status:"
	@echo ""
	@echo "Docker Services:"
	@docker-compose ps
	@echo ""
	@echo "Node Process:"
	@ps aux | grep -E "node|nest" | grep -v grep || echo "No Node process running"

# Quick restart
restart: docker-down docker-up
	@echo "Services restarted!"

# Production build and run
prod: build
	@echo "Starting production server..."
	npm run start:prod

# Run specific test file
test-file:
	@read -p "Enter test file path: " file; \
	npm test $$file

# Update dependencies
update:
	@echo "Checking for outdated packages..."
	npm outdated
	@read -p "Update all packages? (y/n): " confirm; \
	if [ "$$confirm" = "y" ]; then \
		npm update; \
		echo "Packages updated!"; \
	fi

# Create .env from example
env:
	@if [ ! -f .env ]; then \
		cp .env.example .env; \
		echo ".env file created from .env.example"; \
		echo "Please update it with your configuration"; \
	else \
		echo ".env file already exists"; \
	fi

# Generate Postman collection from OpenAPI spec
postman:
	@echo "Generating Postman collection from OpenAPI specification..."
	npm run postman:generate
	@echo "Postman collection generated successfully!"
	@echo "Import the following files into Postman:"
	@echo "  - Collection: exports/postman-collection.json"
	@echo "  - Environment: exports/postman-environment.json"

# Generate all documentation
docs:
	@echo "Generating all documentation files..."
	npm run docs:generate
	@echo "Documentation generation complete!"

# Default target
.DEFAULT_GOAL := help